import type { Database } from "bun:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { now } from "./db";
import { errors } from "./errors";

export type Permission = "full_access" | "sending_access";

export interface ApiKeyRow {
  id: string;
  name: string;
  token_hash: string;
  token_prefix: string;
  permission: Permission;
  domain_id: string | null;
  created_at: string;
  last_used_at: string | null;
}

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function base62(bytes: Buffer) {
  let out = "";
  for (const b of bytes) out += ALPHABET[b % 62];
  return out;
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function createApiKey(
  db: Database,
  input: { name: string; permission?: Permission; domainId?: string | null },
): { id: string; token: string } {
  const id = crypto.randomUUID();
  const token = `mr_${base62(randomBytes(8))}_${base62(randomBytes(24))}`;
  db.query(
    `INSERT INTO api_keys (id, name, token_hash, token_prefix, permission, domain_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, input.name, hashToken(token), token.slice(0, 11), input.permission ?? "full_access", input.domainId ?? null, now());
  return { id, token };
}

export function authenticate(db: Database, header: string | undefined): ApiKeyRow {
  const token = header?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) throw errors.missingApiKey();
  const row = db.query<ApiKeyRow, [string]>("SELECT * FROM api_keys WHERE token_hash = ?").get(hashToken(token));
  if (!row) throw errors.invalidApiKey();
  // Writing on every request is wasteful; a minute of precision is plenty for "last used".
  if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > 60_000) {
    db.query("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(now(), row.id);
  }
  return row;
}

/** Token bucket per API key. Mirrors Resend's `ratelimit-*` response headers. */
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; updated: number }>();
  constructor(private perSecond: number) {}

  take(key: string): { ok: boolean; remaining: number; resetSeconds: number } {
    const t = Date.now();
    const b = this.buckets.get(key) ?? { tokens: this.perSecond, updated: t };
    b.tokens = Math.min(this.perSecond, b.tokens + ((t - b.updated) / 1000) * this.perSecond);
    b.updated = t;
    const ok = b.tokens >= 1;
    if (ok) b.tokens -= 1;
    this.buckets.set(key, b);
    return { ok, remaining: Math.floor(b.tokens), resetSeconds: Math.ceil((1 - Math.min(1, b.tokens)) / this.perSecond) || 1 };
  }

  get limit() {
    return this.perSecond;
  }
}
