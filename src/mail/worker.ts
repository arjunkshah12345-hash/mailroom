import type { Database } from "bun:sqlite";
import type Mail from "nodemailer/lib/mailer";
import type { Config } from "../config";
import { getDomain, type DomainRow } from "./domains";
import { getEmail, parseAddress, recordEvent, type EmailRow } from "./emails";
import { addClickTracking, addOpenPixel, trackingSecret } from "./tracking";
import type { Transport } from "./transport";
import { deliverDue } from "./webhooks";

export function buildMessage(e: EmailRow, domain: DomainRow | null, cfg: Config, secret: string): Mail.Options {
  const fromAddr = parseAddress(e.from_addr)!;
  const fromDomain = fromAddr.split("@")[1]!;
  let html = e.html ?? undefined;
  if (html && domain?.click_tracking) html = addClickTracking(html, cfg.publicUrl, e.id, secret);
  if (html && domain?.open_tracking) html = addOpenPixel(html, cfg.publicUrl, e.id, secret);
  const replyTo = JSON.parse(e.reply_to_json) as string[];
  const attachments = JSON.parse(e.attachments_json) as {
    content: string;
    filename: string;
    content_type?: string;
    content_id?: string;
  }[];

  return {
    from: e.from_addr,
    to: JSON.parse(e.to_json),
    cc: JSON.parse(e.cc_json),
    bcc: JSON.parse(e.bcc_json),
    replyTo: replyTo.length ? replyTo : undefined,
    subject: e.subject,
    html,
    text: e.text ?? undefined,
    messageId: `<${e.id}@${fromDomain}>`,
    headers: { ...JSON.parse(e.headers_json), "X-Mailroom-Email-ID": e.id },
    attachments: attachments.map((a) => ({
      filename: a.filename,
      content: a.content,
      encoding: "base64",
      contentType: a.content_type,
      cid: a.content_id,
    })),
    dkim: domain
      ? { domainName: domain.name, keySelector: domain.dkim_selector, privateKey: domain.dkim_private_key }
      : undefined,
  };
}

export class Worker {
  private timer: ReturnType<typeof setInterval> | null = null;
  private inflight = 0;
  private ticking = false;
  private idle: (() => void)[] = [];

  constructor(
    private db: Database,
    private cfg: Config,
    private transport: Transport,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  start() {
    // Anything left mid-send by a crash goes back to the queue.
    this.db.query("UPDATE emails SET status = 'queued' WHERE status = 'sending'").run();
    this.db.query("UPDATE webhook_deliveries SET status = 'pending' WHERE status = 'sending'").run();
    this.timer = setInterval(() => void this.tick(), this.cfg.pollIntervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.transport.close();
  }

  /** One pass over due emails and webhooks. Exposed for tests. */
  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const free = this.cfg.workerConcurrency - this.inflight;
      if (free > 0) {
        const due = this.db
          .query<EmailRow, [number, number]>(
            "SELECT * FROM emails WHERE status IN ('queued','scheduled') AND next_attempt_at <= ? ORDER BY next_attempt_at LIMIT ?",
          )
          .all(Date.now(), free);
        for (const e of due) {
          const claim = this.db
            .query("UPDATE emails SET status = 'sending' WHERE id = ? AND status IN ('queued','scheduled')")
            .run(e.id);
          if (claim.changes === 0) continue;
          this.inflight++;
          void this.process(e).finally(() => {
            this.inflight--;
            if (this.inflight === 0) this.idle.splice(0).forEach((f) => f());
          });
        }
      }
      await deliverDue(this.db, this.cfg, this.fetchImpl);
    } finally {
      this.ticking = false;
    }
  }

  /** Resolves when no email is mid-send. */
  drain() {
    return this.inflight === 0 ? Promise.resolve() : new Promise<void>((r) => this.idle.push(r));
  }

  private async process(e: EmailRow) {
    const domain = e.domain_id ? getDomain(this.db, e.domain_id) : null;
    const attempts = e.attempts + 1;
    const allRcpts = [...JSON.parse(e.to_json), ...JSON.parse(e.cc_json), ...JSON.parse(e.bcc_json)].map(
      (a: string) => parseAddress(a)!,
    );
    const rcpts = e.pending_json ? (JSON.parse(e.pending_json) as string[]) : allRcpts;

    let outcome;
    try {
      const msg = buildMessage(e, domain ?? null, this.cfg, trackingSecret(this.db));
      outcome = await this.transport.send(msg, { from: parseAddress(e.from_addr)!, to: rcpts });
    } catch (err) {
      outcome = { kind: "temporary" as const, response: (err as Error).message, remaining: rcpts, delivered: [] };
    }

    const set = (status: string, extra: Record<string, unknown> = {}) => {
      const cols = Object.keys(extra).map((k) => `, ${k} = ?`).join("");
      this.db
        .query(`UPDATE emails SET status = ?, attempts = ?${cols} WHERE id = ?`)
        .run(status, attempts, ...(Object.values(extra) as (string | number | null)[]), e.id);
    };
    const fresh = () => getEmail(this.db, e.id)!;

    switch (outcome.kind) {
      case "delivered":
        set("sent", { last_error: null, pending_json: null, raw: outcome.raw ?? null, message_id: `<${e.id}>` });
        recordEvent(this.db, fresh(), "email.sent");
        recordEvent(this.db, fresh(), "email.delivered");
        break;
      case "sent":
        set("sent", { last_error: null, pending_json: null });
        recordEvent(this.db, fresh(), "email.sent");
        break;
      case "bounced":
        set("failed", { last_error: outcome.response, pending_json: null });
        recordEvent(this.db, fresh(), "email.bounced", {
          bounce: { type: "Permanent", subType: "General", message: outcome.response, recipients: outcome.recipients },
        });
        break;
      case "temporary": {
        const delay = this.cfg.retrySchedule[attempts - 1];
        if (attempts >= this.cfg.maxAttempts || delay === undefined) {
          set("failed", { last_error: outcome.response, pending_json: JSON.stringify(outcome.remaining) });
          recordEvent(this.db, fresh(), "email.failed", { failed: { reason: outcome.response } });
          break;
        }
        set("queued", {
          last_error: outcome.response,
          next_attempt_at: Date.now() + delay * 1000,
          pending_json: JSON.stringify(outcome.remaining),
        });
        if (e.last_event !== "delivery_delayed") {
          recordEvent(this.db, fresh(), "email.delivery_delayed", { delay: { message: outcome.response } });
        }
      }
    }
  }
}
