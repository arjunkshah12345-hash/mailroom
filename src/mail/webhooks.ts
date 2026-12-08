import type { Database } from "bun:sqlite";
import { createHmac, randomBytes } from "node:crypto";
import type { Config } from "../config";
import { now } from "../db";

export const EVENT_TYPES = [
  "email.sent",
  "email.delivered",
  "email.delivery_delayed",
  "email.bounced",
  "email.failed",
  "email.opened",
  "email.clicked",
  "email.scheduled",
  "email.canceled",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface WebhookRow {
  id: string;
  endpoint: string;
  events_json: string;
  secret: string;
  status: "enabled" | "disabled";
  created_at: string;
}

interface DeliveryRow {
  id: string;
  webhook_id: string;
  type: string;
  payload: string;
  status: string;
  attempts: number;
  next_attempt_at: number;
  created_at: string;
}

export function newSigningSecret() {
  return `whsec_${randomBytes(24).toString("base64")}`;
}

/**
 * Standard Webhooks signature (the scheme Svix and Resend use):
 * base64(HMAC-SHA256(base64decode(secret without "whsec_"), `${id}.${timestamp}.${body}`)).
 */
export function sign(secret: string, id: string, timestamp: number, body: string) {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
}

export function serializeWebhook(w: WebhookRow, includeSecret = false) {
  return {
    object: "webhook",
    id: w.id,
    endpoint: w.endpoint,
    events: JSON.parse(w.events_json),
    status: w.status,
    created_at: w.created_at,
    ...(includeSecret ? { signing_secret: w.secret } : {}),
  };
}

/** Fan an event out to every enabled webhook subscribed to it. */
export function enqueueEvent(db: Database, type: EventType, data: Record<string, unknown>) {
  const hooks = db.query<WebhookRow, []>("SELECT * FROM webhooks WHERE status = 'enabled'").all();
  const createdAt = now();
  const payload = JSON.stringify({ type, created_at: createdAt, data });
  const insert = db.query(
    `INSERT INTO webhook_deliveries (id, webhook_id, type, payload, status, next_attempt_at, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
  );
  for (const h of hooks) {
    const events = JSON.parse(h.events_json) as string[];
    if (!events.includes(type)) continue;
    insert.run(`msg_${crypto.randomUUID().replaceAll("-", "")}`, h.id, type, payload, Date.now(), createdAt);
  }
}

export async function deliverDue(db: Database, cfg: Config, fetchImpl: typeof fetch = fetch) {
  const due = db
    .query<DeliveryRow, [number]>(
      "SELECT * FROM webhook_deliveries WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY rowid LIMIT 50",
    )
    .all(Date.now());
  // Endpoints are served in parallel, but each endpoint gets its events in the order they happened.
  const byHook = new Map<string, DeliveryRow[]>();
  for (const d of due) byHook.set(d.webhook_id, [...(byHook.get(d.webhook_id) ?? []), d]);
  await Promise.all(
    [...byHook.values()].map(async (queue) => {
      for (const d of queue) await deliverOne(db, cfg, fetchImpl, d);
    }),
  );
}

async function deliverOne(db: Database, cfg: Config, fetchImpl: typeof fetch, d: DeliveryRow) {
  const hook = db.query<WebhookRow, [string]>("SELECT * FROM webhooks WHERE id = ?").get(d.webhook_id);
  if (!hook) {
    db.query("UPDATE webhook_deliveries SET status = 'failed', last_error = 'webhook deleted' WHERE id = ?").run(d.id);
    return;
  }
  // Claim the row so a slow endpoint is not hit twice by overlapping ticks.
  const claimed = db
    .query("UPDATE webhook_deliveries SET status = 'sending' WHERE id = ? AND status = 'pending'")
    .run(d.id);
  if (claimed.changes === 0) return;

  const ts = Math.floor(Date.now() / 1000);
  const signature = sign(hook.secret, d.id, ts, d.payload);
  let code: number | null = null;
  let error: string | null = null;
  try {
    const res = await fetchImpl(hook.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Mailroom-Webhooks/1.0",
        "svix-id": d.id,
        "svix-timestamp": String(ts),
        "svix-signature": signature,
        "webhook-id": d.id,
        "webhook-timestamp": String(ts),
        "webhook-signature": signature,
      },
      body: d.payload,
      signal: AbortSignal.timeout(15_000),
    });
    code = res.status;
    if (!res.ok) error = `HTTP ${res.status}`;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const attempts = d.attempts + 1;
  if (!error) {
    db.query(
      "UPDATE webhook_deliveries SET status = 'delivered', attempts = ?, last_status_code = ?, last_error = NULL WHERE id = ?",
    ).run(attempts, code, d.id);
    return;
  }
  const delay = cfg.webhookRetrySchedule[attempts - 1];
  db.query(
    "UPDATE webhook_deliveries SET status = ?, attempts = ?, next_attempt_at = ?, last_status_code = ?, last_error = ? WHERE id = ?",
  ).run(delay === undefined ? "failed" : "pending", attempts, Date.now() + (delay ?? 0) * 1000, code, error, d.id);
}
