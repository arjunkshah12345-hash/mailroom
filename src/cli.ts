import { createApiKey } from "./auth";
import { loadConfig } from "./config";
import { openDb } from "./db";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};

const cfg = loadConfig();
const db = openDb(cfg.databasePath);

switch (cmd) {
  case "create-key": {
    const permission = flag("permission") === "sending_access" ? "sending_access" : "full_access";
    const { id, token } = createApiKey(db, { name: flag("name") ?? "CLI", permission });
    console.log(JSON.stringify({ id, token }, null, 2));
    break;
  }
  case "list-keys": {
    console.table(db.query("SELECT id, name, token_prefix, permission, created_at, last_used_at FROM api_keys").all());
    break;
  }
  default:
    console.log(`Usage:
  bun src/cli.ts create-key [--name NAME] [--permission full_access|sending_access]
  bun src/cli.ts list-keys`);
    process.exit(cmd ? 1 : 0);
}
