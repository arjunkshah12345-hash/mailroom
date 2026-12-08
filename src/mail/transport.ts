import { promises as dns } from "node:dns";
import nodemailer from "nodemailer";
import type Mail from "nodemailer/lib/mailer";
import type { Config } from "../config";

export type SendOutcome =
  /** The recipient server (or the dev log) accepted the message. */
  | { kind: "delivered"; response: string; raw?: string }
  /** A relay accepted it; final delivery is the relay's job. */
  | { kind: "sent"; response: string }
  /** Permanent rejection (5xx). */
  | { kind: "bounced"; response: string; recipients: string[] }
  /** Temporary failure (4xx, timeout, connection refused). `remaining` are the recipients still to try. */
  | { kind: "temporary"; response: string; remaining: string[]; delivered: string[] };

export interface Transport {
  send(msg: Mail.Options, envelope: { from: string; to: string[] }): Promise<SendOutcome>;
  close(): void;
}

function classify(err: unknown, recipients: string[]): SendOutcome {
  const e = err as { responseCode?: number; response?: string; message?: string; rejected?: string[] };
  const response = e.response ?? e.message ?? String(err);
  if (e.responseCode && e.responseCode >= 500) {
    return { kind: "bounced", response, recipients: e.rejected?.length ? e.rejected : recipients };
  }
  return { kind: "temporary", response, remaining: recipients, delivered: [] };
}

/** Dev transport: renders the full MIME message (with DKIM) and keeps it, without sending anything. */
export function logTransport(): Transport {
  const t = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
  return {
    async send(msg, envelope) {
      const info = await t.sendMail({ ...msg, envelope });
      return { kind: "delivered", response: "250 stored by log transport", raw: (info.message as Buffer).toString("utf8") };
    },
    close() {},
  };
}

/** Hands mail to an upstream SMTP relay (SES, Postmark, Mailgun, your own Postfix…). */
export function smtpTransport(url: string): Transport {
  const t = nodemailer.createTransport(url.includes("pool=") ? url : `${url}${url.includes("?") ? "&" : "?"}pool=true`);
  return {
    async send(msg, envelope) {
      try {
        const info = await t.sendMail({ ...msg, envelope });
        if (info.rejected.length && !info.accepted.length) {
          return { kind: "bounced", response: info.response, recipients: info.rejected.map(String) };
        }
        return { kind: "sent", response: info.response };
      } catch (err) {
        return classify(err, envelope.to);
      }
    },
    close: () => t.close(),
  };
}

type MxResolver = (domain: string) => Promise<{ exchange: string; priority: number }[]>;

/** Delivers straight to each recipient domain's MX hosts, like a real MTA. Needs outbound port 25. */
export function mxTransport(cfg: Config, resolveMx: MxResolver = (d) => dns.resolveMx(d), port = 25): Transport {
  async function hostsFor(domain: string) {
    try {
      const mx = await resolveMx(domain);
      if (mx.length) return mx.sort((a, b) => a.priority - b.priority).map((m) => m.exchange);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== "ENODATA" && code !== "ENOTFOUND") throw err;
    }
    return [domain]; // RFC 5321 §5.1 implicit MX
  }

  return {
    async send(msg, envelope) {
      const byDomain = new Map<string, string[]>();
      for (const r of envelope.to) {
        const d = r.split("@")[1]!.toLowerCase();
        byDomain.set(d, [...(byDomain.get(d) ?? []), r]);
      }
      const delivered: string[] = [];
      const bounced: string[] = [];
      const remaining: string[] = [];
      const responses: string[] = [];

      for (const [domain, rcpts] of byDomain) {
        let outcome: SendOutcome | null = null;
        let hosts: string[];
        try {
          hosts = await hostsFor(domain);
        } catch (err) {
          remaining.push(...rcpts);
          responses.push(`${domain}: DNS lookup failed (${(err as Error).message})`);
          continue;
        }
        for (const host of hosts) {
          const t = nodemailer.createTransport({
            host,
            port,
            name: cfg.ehloName,
            secure: false,
            opportunisticTLS: true,
            tls: { rejectUnauthorized: false },
            connectionTimeout: 30_000,
            greetingTimeout: 30_000,
          } as nodemailer.TransportOptions);
          try {
            const info = await t.sendMail({ ...msg, envelope: { from: envelope.from, to: rcpts } });
            outcome = { kind: "delivered", response: info.response };
            delivered.push(...info.accepted.map(String));
            bounced.push(...info.rejected.map(String));
          } catch (err) {
            outcome = classify(err, rcpts);
          } finally {
            t.close();
          }
          if (outcome.kind !== "temporary") break; // only fall through to the next MX on temporary failures
        }
        responses.push(`${domain}: ${outcome!.response}`);
        if (outcome!.kind === "bounced") bounced.push(...outcome!.recipients);
        if (outcome!.kind === "temporary") remaining.push(...rcpts);
      }

      const response = responses.join("; ");
      if (remaining.length) return { kind: "temporary", response, remaining, delivered };
      if (!delivered.length) return { kind: "bounced", response, recipients: bounced };
      return { kind: "delivered", response };
    },
    close() {},
  };
}

export function createTransport(cfg: Config): Transport {
  if (cfg.transport === "smtp") return smtpTransport(cfg.smtpUrl!);
  if (cfg.transport === "mx") return mxTransport(cfg);
  return logTransport();
}
