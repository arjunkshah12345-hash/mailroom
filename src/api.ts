import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { authenticate, createApiKey, RateLimiter, type ApiKeyRow } from "./auth";
import type { Config } from "./config";
import { now } from "./db";
import { ApiError, errorResponse, errors } from "./errors";
import {
  createDomain,
  findDomainByName,
  getDomain,
  isValidDomain,
  serializeDomain,
  verifyDomain,
  type DomainRow,
  type TxtResolver,
} from "./mail/domains";
import {
  getEmail,
  insertEmail,
  parseScheduledAt,
  prepareEmail,
  recordEvent,
  serializeEmail,
  type EmailRow,
} from "./mail/emails";
import { EVENT_TYPES, newSigningSecret, serializeWebhook, type WebhookRow } from "./mail/webhooks";

type Env = { Variables: { key: ApiKeyRow } };

export interface ApiDeps {
  db: Database;
  cfg: Config;
  limiter: RateLimiter;
  resolveTxt?: TxtResolver;
}

const IDEMPOTENCY_TTL_MS = 24 * 3600 * 1000;

async function readJson(c: Context): Promise<unknown> {
  const text = await c.req.text();
  if (!text) return {};
  return JSON.parse(text);
}

function paginate<T extends { id: string; created_at: string }>(rows: T[], limit: number) {
  return { has_more: rows.length > limit, rows: rows.slice(0, limit) };
}

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  after: z.string().optional(),
  before: z.string().optional(),
});

export function apiRoutes({ db, cfg, limiter, resolveTxt }: ApiDeps) {
  const api = new Hono<Env>();

  api.onError((err, c) => errorResponse(c, err));
  api.notFound((c) => errorResponse(c, errors.notFound("Route")));

  api.use("*", async (c, next) => {
    const key = authenticate(db, c.req.header("authorization"));
    const rl = limiter.take(key.id);
    c.header("ratelimit-limit", String(limiter.limit));
    c.header("ratelimit-remaining", String(rl.remaining));
    c.header("ratelimit-reset", String(rl.resetSeconds));
    if (!rl.ok) {
      c.header("retry-after", String(rl.resetSeconds));
      throw errors.rateLimited();
    }
    const sendingOnly = c.req.method === "POST" && (c.req.path === "/emails" || c.req.path === "/emails/batch");
    if (key.permission === "sending_access" && !sendingOnly) throw errors.restrictedApiKey();
    c.set("key", key);
    await next();
  });

  /** Replays the stored response when the same Idempotency-Key is reused within 24h. */
  async function idempotent(c: Context<Env>, body: unknown, run: () => Promise<{ status: number; json: unknown }>) {
    const idemKey = c.req.header("idempotency-key");
    if (!idemKey) {
      const r = await run();
      return c.json(r.json as object, r.status as 200);
    }
    if (idemKey.length > 256) throw errors.validation("Idempotency-Key must be at most 256 characters.", 400);
    const key = c.get("key");
    const hash = createHash("sha256").update(JSON.stringify(body)).digest("hex");
    db.query("DELETE FROM idempotency_keys WHERE created_at < ?").run(Date.now() - IDEMPOTENCY_TTL_MS);
    const existing = db
      .query<{ request_hash: string; status_code: number | null; response: string | null }, [string, string]>(
        "SELECT request_hash, status_code, response FROM idempotency_keys WHERE api_key_id = ? AND key = ?",
      )
      .get(key.id, idemKey);
    if (existing) {
      if (existing.request_hash !== hash) {
        throw new ApiError(409, "invalid_idempotent_request", "This Idempotency-Key was already used with a different payload.");
      }
      if (existing.status_code === null) {
        throw new ApiError(409, "concurrent_idempotent_requests", "A request with this Idempotency-Key is still in progress.");
      }
      return c.json(JSON.parse(existing.response!), existing.status_code as 200);
    }
    db.query("INSERT INTO idempotency_keys (api_key_id, key, request_hash, created_at) VALUES (?, ?, ?, ?)").run(
      key.id,
      idemKey,
      hash,
      Date.now(),
    );
    try {
      const r = await run();
      db.query("UPDATE idempotency_keys SET status_code = ?, response = ? WHERE api_key_id = ? AND key = ?").run(
        r.status,
        JSON.stringify(r.json),
        key.id,
        idemKey,
      );
      return c.json(r.json as object, r.status as 200);
    } catch (err) {
      // Failed requests may be retried with the same key.
      db.query("DELETE FROM idempotency_keys WHERE api_key_id = ? AND key = ?").run(key.id, idemKey);
      throw err;
    }
  }

  // ------------------------------------------------------------------ emails
  api.post("/emails", async (c) => {
    const body = await readJson(c);
    return idempotent(c, body, async () => {
      const prepared = await prepareEmail(db, cfg, c.get("key"), body);
      const row = insertEmail(db, c.get("key"), prepared);
      return { status: 200, json: { id: row.id } };
    });
  });

  api.post("/emails/batch", async (c) => {
    const body = await readJson(c);
    if (!Array.isArray(body)) throw errors.validation("Batch body must be an array of emails.");
    if (body.length > 100) throw errors.validation("A batch can contain at most 100 emails.");
    const permissive = c.req.header("x-batch-validation") === "permissive";
    return idempotent(c, body, async () => {
      const prepared: Awaited<ReturnType<typeof prepareEmail>>[] = [];
      const failures: { index: number; message: string }[] = [];
      for (const [i, item] of body.entries()) {
        if (item && typeof item === "object" && "attachments" in item) {
          failures.push({ index: i, message: "Attachments are not supported in batch sends." });
          continue;
        }
        if (item && typeof item === "object" && "scheduled_at" in item) {
          failures.push({ index: i, message: "`scheduled_at` is not supported in batch sends." });
          continue;
        }
        try {
          prepared.push(await prepareEmail(db, cfg, c.get("key"), item));
        } catch (err) {
          if (!permissive) throw err;
          const msg = err instanceof ApiError ? err.message : err instanceof z.ZodError ? err.issues[0]?.message : String(err);
          failures.push({ index: i, message: msg ?? "Invalid email." });
        }
      }
      if (failures.length && !permissive) throw errors.validation(`Email at index ${failures[0]!.index}: ${failures[0]!.message}`);
      const ids = db.transaction(() => prepared.map((p) => ({ id: insertEmail(db, c.get("key"), p).id })))();
      return { status: 200, json: permissive ? { data: ids, errors: failures } : { data: ids } };
    });
  });

  api.get("/emails", (c) => {
    const q = listQuery.parse(c.req.query());
    let rows: EmailRow[];
    if (q.after) {
      const ref = getEmail(db, q.after);
      rows = db
        .query<EmailRow, [string, string, number]>(
          "SELECT * FROM emails WHERE (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT ?",
        )
        .all(ref?.created_at ?? "", ref?.id ?? "", q.limit + 1);
    } else {
      rows = db.query<EmailRow, [number]>("SELECT * FROM emails ORDER BY created_at DESC, id DESC LIMIT ?").all(q.limit + 1);
    }
    const page = paginate(rows, q.limit);
    return c.json({
      object: "list",
      has_more: page.has_more,
      data: page.rows.map((e) => {
        const { html: _h, text: _t, ...rest } = serializeEmail(e);
        return rest;
      }),
    });
  });

  api.get("/emails/:id", (c) => {
    const e = getEmail(db, c.req.param("id"));
    if (!e) throw errors.notFound("Email");
    return c.json(serializeEmail(e));
  });

  api.get("/emails/:id/events", (c) => {
    const e = getEmail(db, c.req.param("id"));
    if (!e) throw errors.notFound("Email");
    const events = db
      .query<{ type: string; data_json: string; created_at: string }, [string]>(
        "SELECT type, data_json, created_at FROM email_events WHERE email_id = ? ORDER BY id",
      )
      .all(e.id);
    return c.json({
      object: "list",
      has_more: false,
      data: events.map((ev) => ({ type: ev.type, created_at: ev.created_at, data: JSON.parse(ev.data_json) })),
    });
  });

  api.patch("/emails/:id", async (c) => {
    const body = z.object({ scheduled_at: z.string() }).parse(await readJson(c));
    const e = getEmail(db, c.req.param("id"));
    if (!e) throw errors.notFound("Email");
    if (e.status !== "scheduled") throw errors.validation("Only scheduled emails can be updated.");
    const at = parseScheduledAt(body.scheduled_at);
    if (at === null) throw errors.validation("`scheduled_at` must be ISO 8601 or like \"in 1 hour\".");
    db.query("UPDATE emails SET scheduled_at = ?, next_attempt_at = ? WHERE id = ? AND status = 'scheduled'").run(
      new Date(at).toISOString(),
      at,
      e.id,
    );
    return c.json({ object: "email", id: e.id });
  });

  api.post("/emails/:id/cancel", (c) => {
    const e = getEmail(db, c.req.param("id"));
    if (!e) throw errors.notFound("Email");
    const res = db.query("UPDATE emails SET status = 'canceled' WHERE id = ? AND status = 'scheduled'").run(e.id);
    if (res.changes === 0) throw errors.validation("Only scheduled emails can be canceled.");
    recordEvent(db, getEmail(db, e.id)!, "email.canceled");
    return c.json({ object: "email", id: e.id });
  });

  // ----------------------------------------------------------------- domains
  const domainBody = z.object({
    name: z.string().transform((s) => s.trim().toLowerCase()),
    region: z.string().optional(),
    open_tracking: z.boolean().optional(),
    click_tracking: z.boolean().optional(),
  });

  api.post("/domains", async (c) => {
    const body = domainBody.parse(await readJson(c));
    if (!isValidDomain(body.name)) throw errors.validation("`name` must be a valid domain name, like example.com.");
    if (findDomainByName(db, body.name)) throw errors.validation(`The ${body.name} domain has already been added.`, 409);
    const d = createDomain(db, cfg, {
      name: body.name,
      region: body.region,
      openTracking: body.open_tracking,
      clickTracking: body.click_tracking,
    });
    const { object: _o, ...rest } = serializeDomain(d, cfg);
    return c.json(rest);
  });

  api.get("/domains", (c) => {
    const rows = db.query<DomainRow, []>("SELECT * FROM domains ORDER BY created_at DESC").all();
    return c.json({ object: "list", has_more: false, data: rows.map((d) => serializeDomain(d, cfg, false)) });
  });

  api.get("/domains/:id", (c) => {
    const d = getDomain(db, c.req.param("id"));
    if (!d) throw errors.notFound("Domain");
    return c.json(serializeDomain(d, cfg));
  });

  api.patch("/domains/:id", async (c) => {
    const body = z
      .object({ open_tracking: z.boolean().optional(), click_tracking: z.boolean().optional(), tls: z.string().optional() })
      .parse(await readJson(c));
    const d = getDomain(db, c.req.param("id"));
    if (!d) throw errors.notFound("Domain");
    db.query("UPDATE domains SET open_tracking = ?, click_tracking = ? WHERE id = ?").run(
      body.open_tracking === undefined ? d.open_tracking : Number(body.open_tracking),
      body.click_tracking === undefined ? d.click_tracking : Number(body.click_tracking),
      d.id,
    );
    return c.json({ object: "domain", id: d.id });
  });

  api.post("/domains/:id/verify", async (c) => {
    const d = getDomain(db, c.req.param("id"));
    if (!d) throw errors.notFound("Domain");
    db.query("UPDATE domains SET status = 'pending' WHERE id = ? AND status != 'verified'").run(d.id);
    await verifyDomain(db, cfg, d, resolveTxt);
    return c.json({ object: "domain", id: d.id });
  });

  api.delete("/domains/:id", (c) => {
    const d = getDomain(db, c.req.param("id"));
    if (!d) throw errors.notFound("Domain");
    db.query("DELETE FROM domains WHERE id = ?").run(d.id);
    return c.json({ object: "domain", id: d.id, deleted: true });
  });

  // ---------------------------------------------------------------- api keys
  api.post("/api-keys", async (c) => {
    const body = z
      .object({
        name: z.string().min(1).max(50),
        permission: z.enum(["full_access", "sending_access"]).optional(),
        domain_id: z.string().optional(),
      })
      .parse(await readJson(c));
    if (body.domain_id && body.permission !== "sending_access") {
      throw errors.validation("`domain_id` can only be set on keys with `sending_access`.");
    }
    if (body.domain_id && !getDomain(db, body.domain_id)) throw errors.notFound("Domain");
    const { id, token } = createApiKey(db, { name: body.name, permission: body.permission, domainId: body.domain_id });
    return c.json({ id, token });
  });

  api.get("/api-keys", (c) => {
    const rows = db
      .query<{ id: string; name: string; created_at: string; last_used_at: string | null }, []>(
        "SELECT id, name, created_at, last_used_at FROM api_keys ORDER BY created_at DESC",
      )
      .all();
    return c.json({ object: "list", has_more: false, data: rows });
  });

  api.delete("/api-keys/:id", (c) => {
    if (c.req.param("id") === c.get("key").id) throw errors.validation("You cannot delete the key you are using.");
    const res = db.query("DELETE FROM api_keys WHERE id = ?").run(c.req.param("id"));
    if (res.changes === 0) throw errors.notFound("API key");
    return c.json({ object: "api_key", id: c.req.param("id"), deleted: true });
  });

  // ---------------------------------------------------------------- webhooks
  const webhookBody = z.object({
    endpoint: z.string().url().refine((u) => /^https?:/.test(u), "must be an http(s) URL"),
    events: z.array(z.enum(EVENT_TYPES)).min(1),
  });

  api.post("/webhooks", async (c) => {
    const body = webhookBody.parse(await readJson(c));
    const id = crypto.randomUUID();
    const secret = newSigningSecret();
    db.query("INSERT INTO webhooks (id, endpoint, events_json, secret, created_at) VALUES (?, ?, ?, ?, ?)").run(
      id,
      body.endpoint,
      JSON.stringify(body.events),
      secret,
      now(),
    );
    return c.json({ object: "webhook", id, signing_secret: secret });
  });

  api.get("/webhooks", (c) => {
    const rows = db.query<WebhookRow, []>("SELECT * FROM webhooks ORDER BY created_at DESC").all();
    return c.json({ object: "list", has_more: false, data: rows.map((w) => serializeWebhook(w)) });
  });

  api.get("/webhooks/:id", (c) => {
    const w = db.query<WebhookRow, [string]>("SELECT * FROM webhooks WHERE id = ?").get(c.req.param("id"));
    if (!w) throw errors.notFound("Webhook");
    return c.json(serializeWebhook(w, true));
  });

  api.patch("/webhooks/:id", async (c) => {
    const body = webhookBody
      .partial()
      .extend({ status: z.enum(["enabled", "disabled"]).optional() })
      .parse(await readJson(c));
    const w = db.query<WebhookRow, [string]>("SELECT * FROM webhooks WHERE id = ?").get(c.req.param("id"));
    if (!w) throw errors.notFound("Webhook");
    db.query("UPDATE webhooks SET endpoint = ?, events_json = ?, status = ? WHERE id = ?").run(
      body.endpoint ?? w.endpoint,
      body.events ? JSON.stringify(body.events) : w.events_json,
      body.status ?? w.status,
      w.id,
    );
    return c.json({ object: "webhook", id: w.id });
  });

  api.delete("/webhooks/:id", (c) => {
    const res = db.query("DELETE FROM webhooks WHERE id = ?").run(c.req.param("id"));
    if (res.changes === 0) throw errors.notFound("Webhook");
    return c.json({ object: "webhook", id: c.req.param("id"), deleted: true });
  });

  return api;
}
