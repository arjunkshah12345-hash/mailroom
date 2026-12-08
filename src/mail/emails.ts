import type { Database } from "bun:sqlite";
import { z } from "zod";
import type { ApiKeyRow } from "../auth";
import type { Config } from "../config";
import { now } from "../db";
import { errors } from "../errors";
import { findDomainByName } from "./domains";
import { enqueueEvent, type EventType } from "./webhooks";

const MAX_RECIPIENTS = 50;
const MAX_ATTACHMENT_BYTES = 40 * 1024 * 1024;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Accepts `a@b.com` or `Name <a@b.com>`; returns the bare address. */
export function parseAddress(input: string): string | null {
  const s = input.trim();
  const angle = s.match(/<([^<>]+)>\s*$/);
  const addr = (angle ? angle[1]! : s).trim();
  return EMAIL_RE.test(addr) ? addr : null;
}

const address = z.string().refine((s) => parseAddress(s) !== null, { message: "must be a valid email address" });
const addressList = z
  .union([address, z.array(address)])
  .transform((v) => (Array.isArray(v) ? v : [v]));
const tagPart = z.string().max(256).regex(/^[A-Za-z0-9_-]+$/, "may only contain ASCII letters, numbers, _ and -");

export const sendEmailSchema = z
  .object({
    from: address,
    to: addressList,
    subject: z.string().min(1).max(998),
    html: z.string().optional(),
    text: z.string().optional(),
    cc: addressList.optional(),
    bcc: addressList.optional(),
    reply_to: addressList.optional(),
    headers: z.record(z.string()).optional(),
    tags: z.array(z.object({ name: tagPart, value: tagPart })).optional(),
    scheduled_at: z.string().optional(),
    attachments: z
      .array(
        z
          .object({
            content: z.string().optional(),
            filename: z.string().optional(),
            path: z.string().url().optional(),
            content_type: z.string().optional(),
            content_id: z.string().optional(),
          })
          .refine((a) => a.content || a.path, { message: "attachment needs `content` or `path`" }),
      )
      .optional(),
  })
  .refine((e) => e.html !== undefined || e.text !== undefined, {
    message: "Missing `html` or `text` field.",
    path: ["html"],
  });

export type SendEmailInput = z.input<typeof sendEmailSchema>;

export interface EmailRow {
  id: string;
  api_key_id: string | null;
  domain_id: string | null;
  from_addr: string;
  to_json: string;
  cc_json: string;
  bcc_json: string;
  reply_to_json: string;
  subject: string;
  html: string | null;
  text: string | null;
  headers_json: string;
  tags_json: string;
  attachments_json: string;
  status: "queued" | "scheduled" | "sending" | "sent" | "failed" | "canceled";
  last_event: string;
  scheduled_at: string | null;
  next_attempt_at: number;
  attempts: number;
  message_id: string | null;
  last_error: string | null;
  /** Recipients still to deliver after a partial temporary failure (mx transport). */
  pending_json: string | null;
  raw: string | null;
  created_at: string;
}

/** ISO 8601, or Resend-style natural language such as "in 10 min" / "in 2 hours" / "tomorrow". */
export function parseScheduledAt(input: string, ref = Date.now()): number | null {
  const iso = Date.parse(input);
  if (!Number.isNaN(iso) && /\d{4}-\d{2}-\d{2}/.test(input)) return iso;
  const s = input.trim().toLowerCase();
  if (s === "tomorrow") return ref + 86_400_000;
  const m = s.match(/^in\s+(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)$/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2]![0];
  const mult = unit === "s" ? 1000 : unit === "m" ? 60_000 : unit === "h" ? 3_600_000 : 86_400_000;
  return ref + n * mult;
}

async function resolveAttachments(atts: NonNullable<z.output<typeof sendEmailSchema>["attachments"]>) {
  let total = 0;
  const out = [];
  for (const a of atts) {
    let content = a.content;
    let filename = a.filename;
    if (!content && a.path) {
      const res = await fetch(a.path, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw errors.validation(`Could not fetch attachment from \`${a.path}\` (HTTP ${res.status}).`);
      content = Buffer.from(await res.arrayBuffer()).toString("base64");
      filename ??= new URL(a.path).pathname.split("/").pop() || "attachment";
    }
    total += Math.floor(((content ?? "").length * 3) / 4);
    out.push({ content, filename: filename ?? "attachment", content_type: a.content_type, content_id: a.content_id });
  }
  if (total > MAX_ATTACHMENT_BYTES) throw errors.validation("Attachments exceed the 40MB limit.");
  return out;
}

/** Validates, authorises and queues one email. Throws ApiError on any problem. */
export async function prepareEmail(db: Database, cfg: Config, key: ApiKeyRow | null, body: unknown) {
  const input = sendEmailSchema.parse(body);
  const fromAddr = parseAddress(input.from)!;
  const fromDomain = fromAddr.split("@")[1]!.toLowerCase();

  const recipients = input.to.length + (input.cc?.length ?? 0) + (input.bcc?.length ?? 0);
  if (input.to.length > MAX_RECIPIENTS) throw errors.validation(`Too many recipients in \`to\` (max ${MAX_RECIPIENTS}).`);
  if (recipients === 0) throw errors.validation("Missing `to` field.");

  const domain = findDomainByName(db, fromDomain);
  if (!cfg.allowUnverifiedDomains) {
    if (!domain || domain.status !== "verified") {
      throw errors.validation(
        `The ${fromDomain} domain is not verified. Add and verify it on the Domains page before sending.`,
        403,
      );
    }
  }
  if (key?.domain_id && key.domain_id !== domain?.id) {
    throw errors.validation(`This API key can only send from its own domain, not ${fromDomain}.`, 403);
  }

  let scheduledMs: number | null = null;
  if (input.scheduled_at) {
    scheduledMs = parseScheduledAt(input.scheduled_at);
    if (scheduledMs === null) throw errors.validation("`scheduled_at` must be ISO 8601 or like \"in 1 hour\".");
    if (scheduledMs > Date.now() + 30 * 86_400_000) throw errors.validation("`scheduled_at` can be at most 30 days ahead.");
  }
  const scheduled = scheduledMs !== null && scheduledMs > Date.now() + 1000;

  const attachments = input.attachments ? await resolveAttachments(input.attachments) : [];
  return { input, domain, scheduled, scheduledMs, attachments };
}

export function insertEmail(db: Database, key: ApiKeyRow | null, p: Awaited<ReturnType<typeof prepareEmail>>) {
  const id = crypto.randomUUID();
  const { input, domain, scheduled, scheduledMs, attachments } = p;
  db.query(
    `INSERT INTO emails (id, api_key_id, domain_id, from_addr, to_json, cc_json, bcc_json, reply_to_json, subject, html, text,
       headers_json, tags_json, attachments_json, status, last_event, scheduled_at, next_attempt_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    key?.id ?? null,
    domain?.id ?? null,
    input.from,
    JSON.stringify(input.to),
    JSON.stringify(input.cc ?? []),
    JSON.stringify(input.bcc ?? []),
    JSON.stringify(input.reply_to ?? []),
    input.subject,
    input.html ?? null,
    input.text ?? null,
    JSON.stringify(input.headers ?? {}),
    JSON.stringify(input.tags ?? []),
    JSON.stringify(attachments),
    scheduled ? "scheduled" : "queued",
    scheduled ? "scheduled" : "queued",
    scheduled ? new Date(scheduledMs!).toISOString() : null,
    scheduled ? scheduledMs! : Date.now(),
    now(),
  );
  const row = getEmail(db, id)!;
  if (scheduled) recordEvent(db, row, "email.scheduled");
  return row;
}

export function getEmail(db: Database, id: string) {
  return db.query<EmailRow, [string]>("SELECT * FROM emails WHERE id = ?").get(id);
}

const LAST_EVENT: Partial<Record<EventType, string>> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delivery_delayed",
  "email.bounced": "bounced",
  "email.failed": "failed",
  "email.opened": "opened",
  "email.clicked": "clicked",
  "email.scheduled": "scheduled",
  "email.canceled": "canceled",
};

/** Persists an event, updates `last_event` and fans it out to webhooks. */
export function recordEvent(db: Database, email: EmailRow, type: EventType, extra: Record<string, unknown> = {}) {
  db.query("INSERT INTO email_events (email_id, type, data_json, created_at) VALUES (?, ?, ?, ?)").run(
    email.id,
    type,
    JSON.stringify(extra),
    now(),
  );
  db.query("UPDATE emails SET last_event = ? WHERE id = ?").run(LAST_EVENT[type] ?? type, email.id);
  const tags = JSON.parse(email.tags_json) as { name: string; value: string }[];
  enqueueEvent(db, type, {
    email_id: email.id,
    from: email.from_addr,
    to: JSON.parse(email.to_json),
    subject: email.subject,
    created_at: email.created_at,
    ...(tags.length ? { tags: Object.fromEntries(tags.map((t) => [t.name, t.value])) } : {}),
    ...extra,
  });
}

export function serializeEmail(e: EmailRow) {
  const reply = JSON.parse(e.reply_to_json) as string[];
  return {
    object: "email",
    id: e.id,
    to: JSON.parse(e.to_json),
    from: e.from_addr,
    created_at: e.created_at,
    subject: e.subject,
    html: e.html,
    text: e.text,
    bcc: JSON.parse(e.bcc_json),
    cc: JSON.parse(e.cc_json),
    reply_to: reply.length ? reply : null,
    last_event: e.last_event,
    scheduled_at: e.scheduled_at,
    tags: JSON.parse(e.tags_json),
  };
}
