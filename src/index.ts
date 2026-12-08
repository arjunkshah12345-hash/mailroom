import { createApp } from "./app";
import { createApiKey } from "./auth";
import { loadConfig } from "./config";

const cfg = loadConfig();
const { app, db, worker } = createApp(cfg);

// First boot: mint an API key so the server is usable straight away.
const keyCount = db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM api_keys").get()!.n;
if (keyCount === 0) {
  const { token } = createApiKey(db, { name: "Default" });
  console.log(`\n  First run: created an API key (shown once, store it somewhere safe)\n\n    ${token}\n`);
}

worker.start();
const server = Bun.serve({ port: cfg.port, fetch: app.fetch });
console.log(`Mailroom listening on ${cfg.publicUrl} (port ${server.port}, ${cfg.transport} transport)`);
if (cfg.transport === "log") console.log("  log transport: nothing leaves this machine. Messages are kept in the dashboard.");
if (!cfg.adminPassword && cfg.transport !== "log") console.log("  Dashboard disabled: set ADMIN_PASSWORD to enable it.");

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    worker.stop();
    await worker.drain();
    server.stop();
    db.close();
    process.exit(0);
  });
}
