import { createApp, type AppOptions } from "../src/app";
import { createApiKey } from "../src/auth";
import { loadConfig, type Config } from "../src/config";
import { openDb } from "../src/db";

export async function startServer(overrides: Partial<Config> = {}, opts: AppOptions = {}) {
  const cfg = loadConfig({}, { databasePath: ":memory:", pollIntervalMs: 20, rateLimitPerSecond: 1000, ...overrides });
  const db = opts.db ?? openDb(":memory:");
  const { app, worker } = createApp(cfg, { ...opts, db });
  const server = Bun.serve({ port: 0, fetch: app.fetch });
  const base = `http://localhost:${server.port}`;
  cfg.publicUrl = base;
  const { token } = createApiKey(db, { name: "test" });
  worker.start();

  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  return {
    cfg,
    db,
    base,
    token,
    worker,
    call,
    /** Polls until `fn` returns a truthy value. */
    async until<T>(fn: () => T | Promise<T>, ms = 5000): Promise<T> {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const v = await fn();
        if (v) return v;
        await Bun.sleep(25);
      }
      throw new Error("timed out waiting for condition");
    },
    async stop() {
      worker.stop();
      await worker.drain();
      server.stop(true);
    },
  };
}

/** A local HTTP endpoint that records webhook deliveries. */
export function webhookSink(status = 200) {
  const received: { headers: Record<string, string>; body: string }[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      received.push({ headers: Object.fromEntries(req.headers.entries()), body: await req.text() });
      return new Response("ok", { status });
    },
  });
  return { url: `http://localhost:${server.port}/hook`, received, stop: () => server.stop(true) };
}
