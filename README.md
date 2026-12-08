# Mailroom

An open-source, self-hostable email API. It speaks Resend's REST API, so the official `resend` SDK works against it with one environment variable:

```ts
// RESEND_BASE_URL=https://mail.yourcompany.com
import { Resend } from "resend";

const resend = new Resend("mr_…"); // a Mailroom API key
await resend.emails.send({
  from: "Acme <hello@acme.com>",
  to: ["jane@example.com"],
  subject: "Welcome",
  html: "<p>It works</p>",
});
```

It's one Bun process with SQLite. There's no Redis and no separate worker to run.

## What you get

| | |
| --- | --- |
| **Sending** | `POST /emails`, `POST /emails/batch` (strict and permissive validation), cc/bcc/reply-to, custom headers, tags, attachments (base64 or remote `path`), `Idempotency-Key` |
| **Scheduling** | `scheduled_at` as ISO 8601 or `"in 2 hours"`; reschedule with `PATCH /emails/:id`, cancel with `POST /emails/:id/cancel` |
| **Domains** | A 2048-bit DKIM key per domain, DKIM/SPF/DMARC records to publish, and DNS verification (`POST /domains/:id/verify`). Sending is blocked until the domain verifies |
| **Delivery** | `smtp`: relay through SES, Postmark, Mailgun or your own Postfix. `mx`: deliver straight to recipient MX hosts like an MTA. `log`: dev mode, nothing leaves the machine |
| **Reliability** | SQLite-backed queue, retries with backoff on 4xx and timeouts, permanent 5xx → `email.bounced`, crash-safe (in-flight mail is re-queued on boot) |
| **Webhooks** | `email.sent`, `delivered`, `delivery_delayed`, `bounced`, `failed`, `opened`, `clicked`, `scheduled`, `canceled`. Signed with the Standard Webhooks / Svix scheme, so `resend.webhooks.verify()` accepts them. Delivered in order per endpoint, retried for about 17 hours |
| **Tracking** | Per-domain open pixel and click rewriting. Click links are HMAC-signed, so the redirect can't be abused as an open redirect |
| **API keys** | `full_access` or `sending_access`, optionally locked to one domain. Stored as SHA-256 hashes |
| **Limits** | Per-key token-bucket rate limiting with `ratelimit-*` headers, the same as Resend |
| **Dashboard** | `/dashboard`: email log with search, a sandboxed HTML preview, the raw MIME in dev mode, an event timeline, and pages for domains/DNS, API keys and webhooks with delivery history, plus a test-send form |

Errors use Resend's `{ statusCode, name, message }` shape (`missing_api_key`, `invalid_api_key`, `validation_error`, `missing_required_field`, `rate_limit_exceeded`, `invalid_idempotent_request`, …).

## Quick start

```bash
bun install
bun start            # log transport: safe to play with, nothing is sent
```

On first boot Mailroom prints an API key once. The dashboard is at `http://localhost:3000/dashboard`. It's open in log mode; set `ADMIN_PASSWORD` for any other mode.

```bash
curl -X POST http://localhost:3000/emails \
  -H "Authorization: Bearer mr_…" -H "Content-Type: application/json" \
  -d '{"from":"Acme <hello@acme.dev>","to":"jane@example.com","subject":"Hi","html":"<p>Hi</p>"}'
```

More keys: `bun src/cli.ts create-key --name prod --permission sending_access`.

### Production

```bash
cp .env.example .env   # set MAILROOM_TRANSPORT, SMTP_URL, PUBLIC_URL, ADMIN_PASSWORD
docker compose up -d
```

Then add your domain in the dashboard and publish the three TXT records. Click **Verify** and start sending.

- **`smtp`** is the easy path. Your provider handles IP reputation; Mailroom adds the API, DKIM signing with your own key, the queue, webhooks and tracking. Set `SPF_MECHANISM` to whatever your provider tells you to include (for example `include:amazonses.com`).
- **`mx`** sends directly. You need outbound port 25 (most clouds block it by default), a PTR record that matches `MAILROOM_EHLO_NAME`, and patience with IP warm-up.

## Configuration

See [`.env.example`](.env.example). Everything is an environment variable; there is no config file.

## Development

```bash
bun test        # 22 end-to-end tests
bun run typecheck
```

The tests start real servers. They drive the **official `resend` SDK** (send, batch, schedule/cancel, list, domains, API keys, webhooks + `webhooks.verify`). They also run a fake SMTP relay for DKIM, bounces, 451-retry and give-up, check direct MX fallback across priorities, open/click tracking, rate limits, and verify each DKIM signature cryptographically with `mailauth`.

## Layout

```
src/
  index.ts           boot: server + worker
  app.ts             routes: API, tracking, dashboard
  api.ts             Resend-compatible REST API
  auth.ts            API keys, rate limiting
  mail/
    emails.ts        validation, scheduling, events
    worker.ts        queue, retries, message building
    transport.ts     log / smtp / mx delivery
    domains.ts       DKIM keys, DNS verification
    webhooks.ts      signing + delivery
    tracking.ts      open pixel, signed click links
  dashboard/         server-rendered admin UI
```

## Not built yet

Inbound email (receiving), audiences/contacts/broadcasts, templates, multi-user accounts, and bounce/complaint ingestion from relay providers' own webhooks (with `smtp`, Mailroom knows what the relay accepted, not what the final mailbox did).

## License

MIT
