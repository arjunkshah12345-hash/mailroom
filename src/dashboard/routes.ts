import type { Database } from "bun:sqlite";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { html } from "hono/html";
import { createApiKey } from "../auth";
import type { Config } from "../config";
import { now } from "../db";
import { ApiError } from "../errors";
import {
  createDomain,
  domainRecords,
  findDomainByName,
  getDomain,
  isValidDomain,
  verifyDomain,
  type DomainRow,
  type TxtResolver,
} from "../mail/domains";
import { getEmail, insertEmail, prepareEmail, type EmailRow } from "../mail/emails";
import { trackingSecret } from "../mail/tracking";
import { EVENT_TYPES, newSigningSecret, type WebhookRow } from "../mail/webhooks";
import { ago, bare, page, pill } from "./layout";

const COOKIE = "mailroom_session";

export function dashboardRoutes({ db, cfg, resolveTxt }: { db: Database; cfg: Config; resolveTxt?: TxtResolver }) {
  const app = new Hono();
  const open = !cfg.adminPassword && cfg.transport === "log"; // local dev only
  const sessionValue = () => createHmac("sha256", trackingSecret(db)).update(`admin:${cfg.adminPassword}`).digest("hex");
  const foot = `${cfg.transport} transport`;

  const loggedIn = (c: Context) => {
    if (open) return true;
    if (!cfg.adminPassword) return false;
    const v = getCookie(c, COOKIE);
    if (!v) return false;
    const a = Buffer.from(v);
    const b = Buffer.from(sessionValue());
    return a.length === b.length && timingSafeEqual(a, b);
  };

  // Cookies are SameSite=Strict; also reject cross-origin form posts outright.
  app.use("*", async (c, next) => {
    if (c.req.method === "POST") {
      const origin = c.req.header("origin");
      if (origin && new URL(origin).host !== new URL(c.req.url).host) return c.text("Cross-origin request blocked", 403);
    }
    const path = new URL(c.req.url).pathname;
    if (path === "/dashboard/login") return next();
    if (!loggedIn(c)) return c.redirect("/dashboard/login");
    await next();
  });

  app.get("/login", (c) => {
    if (!cfg.adminPassword && !open) {
      return c.html(
        bare(
          "Dashboard disabled",
          html`<div class="login card"><h1>Dashboard disabled</h1>
          <p class="sub">Set <span class="mono">ADMIN_PASSWORD</span> to enable the dashboard. The API works without it.</p></div>`,
        ),
      );
    }
    if (loggedIn(c)) return c.redirect("/dashboard/emails");
    const err = c.req.query("e");
    return c.html(
      bare(
        "Log in",
        html`<form class="login card" method="post" action="/dashboard/login">
          <h1>Mailroom</h1><p class="sub">Enter the admin password.</p>
          ${err ? html`<p class="pill bad">Wrong password</p>` : ""}
          <label>Password</label><input type="password" name="password" autofocus style="width:100%">
          <div style="margin-top:16px"><button>Log in</button></div></form>`,
      ),
    );
  });

  app.post("/login", async (c) => {
    const form = await c.req.parseBody();
    const given = Buffer.from(String(form.password ?? ""));
    const want = Buffer.from(cfg.adminPassword ?? "");
    if (!cfg.adminPassword || given.length !== want.length || !timingSafeEqual(given, want)) {
      await Bun.sleep(400);
      return c.redirect("/dashboard/login?e=1");
    }
    setCookie(c, COOKIE, sessionValue(), {
      httpOnly: true,
      sameSite: "Strict",
      secure: cfg.publicUrl.startsWith("https"),
      path: "/dashboard",
      maxAge: 60 * 60 * 24 * 14,
    });
    return c.redirect("/dashboard/emails");
  });

  app.post("/logout", (c) => {
    deleteCookie(c, COOKIE, { path: "/dashboard" });
    return c.redirect("/dashboard/login");
  });

  app.get("/", (c) => c.redirect("/dashboard/emails"));

  // ------------------------------------------------------------------ emails
  app.get("/emails", (c) => {
    const status = c.req.query("status");
    const q = c.req.query("q")?.trim();
    const where: string[] = [];
    const args: string[] = [];
    if (status) {
      where.push("last_event = ?");
      args.push(status);
    }
    if (q) {
      where.push("(to_json LIKE ? OR subject LIKE ? OR from_addr LIKE ?)");
      args.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    const rows = db
      .query<EmailRow, string[]>(
        `SELECT * FROM emails ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 200`,
      )
      .all(...args);
    const statuses = ["", "queued", "scheduled", "sent", "delivered", "delivery_delayed", "bounced", "failed", "opened", "clicked", "canceled"];
    return c.html(
      page(
        "Emails",
        "emails",
        html`<h1>Emails</h1><p class="sub">Everything sent through the API, newest first.</p>
        <form class="inline" method="get" style="margin-bottom:16px">
          <input name="q" placeholder="Search recipient, subject, sender" value="${q ?? ""}" style="min-width:320px">
          <select name="status">${statuses.map((s) => html`<option value="${s}" ${s === (status ?? "") ? "selected" : ""}>${s || "All statuses"}</option>`)}</select>
          <button class="ghost">Filter</button></form>
        ${rows.length
          ? html`<table><thead><tr><th>To</th><th>Status</th><th>Subject</th><th>Sent</th></tr></thead><tbody>
            ${rows.map(
              (e) => html`<tr><td><a href="/dashboard/emails/${e.id}">${(JSON.parse(e.to_json) as string[]).join(", ")}</a></td>
              <td>${pill(e.last_event)}</td><td>${e.subject}</td><td title="${e.created_at}">${ago(e.created_at)}</td></tr>`,
            )}</tbody></table>`
          : html`<div class="empty">No emails yet. Send one with the API or <a href="/dashboard/send"><u>send a test</u></a>.</div>`}`,
        foot,
      ),
    );
  });

  app.get("/emails/:id", (c) => {
    const e = getEmail(db, c.req.param("id"));
    if (!e) return c.notFound();
    const events = db
      .query<{ type: string; data_json: string; created_at: string }, [string]>(
        "SELECT type, data_json, created_at FROM email_events WHERE email_id = ? ORDER BY id",
      )
      .all(e.id);
    const tags = JSON.parse(e.tags_json) as { name: string; value: string }[];
    return c.html(
      page(
        e.subject,
        "emails",
        html`<p class="sub"><a href="/dashboard/emails">← Emails</a></p>
        <h1>${e.subject}</h1><p class="sub mono">${e.id}</p>
        <div class="grid2">
          <div class="card kv">
            <div>From</div><div>${e.from_addr}</div>
            <div>To</div><div>${(JSON.parse(e.to_json) as string[]).join(", ")}</div>
            ${JSON.parse(e.cc_json).length ? html`<div>Cc</div><div>${JSON.parse(e.cc_json).join(", ")}</div>` : ""}
            ${JSON.parse(e.bcc_json).length ? html`<div>Bcc</div><div>${JSON.parse(e.bcc_json).join(", ")}</div>` : ""}
            <div>Status</div><div>${pill(e.last_event)}</div>
            <div>Created</div><div>${e.created_at}</div>
            ${e.scheduled_at ? html`<div>Scheduled</div><div>${e.scheduled_at}</div>` : ""}
            <div>Attempts</div><div>${e.attempts}</div>
            ${tags.length ? html`<div>Tags</div><div>${tags.map((t) => html`<span class="pill">${t.name}: ${t.value}</span> `)}</div>` : ""}
            ${e.last_error ? html`<div>Last error</div><div class="mono">${e.last_error}</div>` : ""}
          </div>
          <div class="card"><ul class="timeline">
            ${events.map((ev) => html`<li><time>${ev.created_at.replace("T", " ").slice(0, 19)}</time><span>${pill(ev.type.replace("email.", ""))}</span>
              ${ev.data_json !== "{}" ? html`<span class="mono" style="color:var(--dim)">${ev.data_json.slice(0, 160)}</span>` : ""}</li>`)}
            ${events.length ? "" : html`<li><span style="color:var(--dim)">Waiting for the worker…</span></li>`}
          </ul></div>
        </div>
        <h2>Preview</h2>
        ${e.html
          ? html`<iframe class="preview" sandbox="" srcdoc="${e.html}"></iframe>`
          : html`<pre>${e.text ?? ""}</pre>`}
        ${e.raw ? html`<h2>Raw MIME <span class="pill">log transport</span></h2><pre class="mono">${e.raw}</pre>` : ""}`,
        foot,
      ),
    );
  });

  // -------------------------------------------------------------------- send
  app.get("/send", (c) => {
    const domains = db.query<DomainRow, []>("SELECT * FROM domains ORDER BY name").all();
    const err = c.req.query("e");
    const hint = domains[0] ? `hello@${domains[0].name}` : "Acme <hello@example.com>";
    return c.html(
      page(
        "Send test",
        "send",
        html`<h1>Send a test email</h1><p class="sub">Goes through the same queue, DKIM signing and tracking as the API.</p>
        ${err ? html`<div class="secret" style="border-color:#4d1f23;background:#1f0d0f">${err}</div>` : ""}
        <form method="post" class="card" style="max-width:720px">
          <label>From</label><input name="from" value="${hint}" style="width:100%">
          <label>To</label><input name="to" placeholder="you@example.com" style="width:100%" required>
          <label>Subject</label><input name="subject" value="Hello from Mailroom" style="width:100%">
          <label>HTML</label><textarea name="html"><h1>It works 🎉</h1><p>Sent by your own <a href="https://github.com">Mailroom</a>.</p></textarea>
          <div style="margin-top:14px"><button>Send</button></div>
        </form>`,
        foot,
      ),
    );
  });

  app.post("/send", async (c) => {
    const f = await c.req.parseBody();
    try {
      const prepared = await prepareEmail(db, cfg, null, {
        from: String(f.from),
        to: String(f.to).split(",").map((s) => s.trim()).filter(Boolean),
        subject: String(f.subject),
        html: String(f.html),
      });
      const row = insertEmail(db, null, prepared);
      return c.redirect(`/dashboard/emails/${row.id}`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : (err as { issues?: { message: string }[] }).issues?.[0]?.message ?? String(err);
      return c.redirect(`/dashboard/send?e=${encodeURIComponent(msg)}`);
    }
  });

  // ----------------------------------------------------------------- domains
  app.get("/domains", (c) => {
    const rows = db.query<DomainRow, []>("SELECT * FROM domains ORDER BY created_at DESC").all();
    const err = c.req.query("e");
    return c.html(
      page(
        "Domains",
        "domains",
        html`<h1>Domains</h1><p class="sub">Verify a domain to send from it. Each one gets its own 2048-bit DKIM key.</p>
        ${err ? html`<div class="secret" style="border-color:#4d1f23;background:#1f0d0f">${err}</div>` : ""}
        <form class="inline card" method="post" action="/dashboard/domains">
          <input name="name" placeholder="mail.example.com" required style="min-width:300px"><button>Add domain</button></form>
        ${rows.length
          ? html`<table><thead><tr><th>Domain</th><th>Status</th><th>Tracking</th><th>Added</th></tr></thead><tbody>
          ${rows.map((d) => html`<tr><td><a href="/dashboard/domains/${d.id}">${d.name}</a></td><td>${pill(d.status)}</td>
            <td>${d.open_tracking ? "opens " : ""}${d.click_tracking ? "clicks" : ""}${!d.open_tracking && !d.click_tracking ? "off" : ""}</td>
            <td>${ago(d.created_at)}</td></tr>`)}</tbody></table>`
          : html`<div class="empty">No domains yet.</div>`}`,
        foot,
      ),
    );
  });

  app.post("/domains", async (c) => {
    const name = String((await c.req.parseBody()).name ?? "").trim().toLowerCase();
    if (!isValidDomain(name)) return c.redirect(`/dashboard/domains?e=${encodeURIComponent("That is not a valid domain name.")}`);
    if (findDomainByName(db, name)) return c.redirect(`/dashboard/domains?e=${encodeURIComponent(`${name} was already added.`)}`);
    const d = createDomain(db, cfg, { name });
    return c.redirect(`/dashboard/domains/${d.id}`);
  });

  app.get("/domains/:id", (c) => {
    const d = getDomain(db, c.req.param("id"));
    if (!d) return c.notFound();
    return c.html(
      page(
        d.name,
        "domains",
        html`<p class="sub"><a href="/dashboard/domains">← Domains</a></p>
        <h1>${d.name} ${pill(d.status)}</h1>
        <p class="sub">Add these TXT records at your DNS provider, then verify. Last checked: ${ago(d.last_checked_at)}.</p>
        <table><thead><tr><th>Type</th><th>Name</th><th>Value</th><th>Status</th></tr></thead><tbody>
        ${domainRecords(d, cfg).map((r) => html`<tr><td>${r.type}<br><span style="color:var(--dim)">${r.record}${r.required ? "" : " · optional"}</span></td>
          <td class="mono">${r.name}</td><td class="mono" style="word-break:break-all;max-width:560px">${r.value}</td><td>${pill(r.status)}</td></tr>`)}
        </tbody></table>
        <div class="inline" style="display:flex;gap:10px;margin-top:16px">
          <form method="post" action="/dashboard/domains/${d.id}/verify"><button>Verify DNS records</button></form>
          <form method="post" action="/dashboard/domains/${d.id}/tracking" class="inline">
            <label style="margin:0"><input type="checkbox" name="open" ${d.open_tracking ? "checked" : ""}> Open tracking</label>
            <label style="margin:0"><input type="checkbox" name="click" ${d.click_tracking ? "checked" : ""}> Click tracking</label>
            <button class="ghost">Save</button></form>
          <form method="post" action="/dashboard/domains/${d.id}/delete" onsubmit="return confirm('Delete ${d.name}?')"><button class="danger">Delete</button></form>
        </div>`,
        foot,
      ),
    );
  });

  app.post("/domains/:id/verify", async (c) => {
    const d = getDomain(db, c.req.param("id"));
    if (!d) return c.notFound();
    await verifyDomain(db, cfg, d, resolveTxt);
    return c.redirect(`/dashboard/domains/${d.id}`);
  });

  app.post("/domains/:id/tracking", async (c) => {
    const f = await c.req.parseBody();
    db.query("UPDATE domains SET open_tracking = ?, click_tracking = ? WHERE id = ?").run(f.open ? 1 : 0, f.click ? 1 : 0, c.req.param("id"));
    return c.redirect(`/dashboard/domains/${c.req.param("id")}`);
  });

  app.post("/domains/:id/delete", (c) => {
    db.query("DELETE FROM domains WHERE id = ?").run(c.req.param("id"));
    return c.redirect("/dashboard/domains");
  });

  // ---------------------------------------------------------------- api keys
  app.get("/api-keys", (c) => {
    const rows = db
      .query<{ id: string; name: string; token_prefix: string; permission: string; domain_id: string | null; created_at: string; last_used_at: string | null }, []>(
        "SELECT id, name, token_prefix, permission, domain_id, created_at, last_used_at FROM api_keys ORDER BY created_at DESC",
      )
      .all();
    const domains = db.query<DomainRow, []>("SELECT * FROM domains ORDER BY name").all();
    const token = getCookie(c, "mailroom_new_token");
    if (token) deleteCookie(c, "mailroom_new_token", { path: "/dashboard" });
    return c.html(
      page(
        "API Keys",
        "api-keys",
        html`<h1>API Keys</h1><p class="sub">Use these as <span class="mono">Authorization: Bearer …</span>, or as the key for the Resend SDK.</p>
        ${token ? html`<div class="secret">Copy this key now. It will not be shown again.<code class="mono">${token}</code></div>` : ""}
        <form class="inline card" method="post" action="/dashboard/api-keys">
          <input name="name" placeholder="Key name" required>
          <select name="permission"><option value="full_access">Full access</option><option value="sending_access">Sending access</option></select>
          <select name="domain_id"><option value="">Any domain</option>${domains.map((d) => html`<option value="${d.id}">${d.name}</option>`)}</select>
          <button>Create key</button></form>
        <table><thead><tr><th>Name</th><th>Token</th><th>Permission</th><th>Last used</th><th>Created</th><th></th></tr></thead><tbody>
        ${rows.map((k) => html`<tr><td>${k.name}</td><td class="mono">${k.token_prefix}…</td><td>${k.permission.replace("_", " ")}</td>
          <td>${ago(k.last_used_at)}</td><td>${ago(k.created_at)}</td>
          <td><form method="post" action="/dashboard/api-keys/${k.id}/delete" onsubmit="return confirm('Revoke ${k.name}?')"><button class="danger">Revoke</button></form></td></tr>`)}
        </tbody></table>`,
        foot,
      ),
    );
  });

  app.post("/api-keys", async (c) => {
    const f = await c.req.parseBody();
    const permission = f.permission === "sending_access" ? "sending_access" : "full_access";
    const domainId = permission === "sending_access" && f.domain_id ? String(f.domain_id) : null;
    const { token } = createApiKey(db, { name: String(f.name || "Untitled"), permission, domainId });
    // Hand the token to the next page view once, via a short-lived cookie, instead of putting it in a URL.
    setCookie(c, "mailroom_new_token", token, { httpOnly: true, sameSite: "Strict", path: "/dashboard", maxAge: 60 });
    return c.redirect("/dashboard/api-keys");
  });

  app.post("/api-keys/:id/delete", (c) => {
    db.query("DELETE FROM api_keys WHERE id = ?").run(c.req.param("id"));
    return c.redirect("/dashboard/api-keys");
  });

  // ---------------------------------------------------------------- webhooks
  app.get("/webhooks", (c) => {
    const hooks = db.query<WebhookRow, []>("SELECT * FROM webhooks ORDER BY created_at DESC").all();
    const deliveries = db
      .query<{ id: string; webhook_id: string; type: string; status: string; attempts: number; last_status_code: number | null; last_error: string | null; created_at: string }, []>(
        "SELECT id, webhook_id, type, status, attempts, last_status_code, last_error, created_at FROM webhook_deliveries ORDER BY created_at DESC LIMIT 50",
      )
      .all();
    const secret = getCookie(c, "mailroom_new_secret");
    if (secret) deleteCookie(c, "mailroom_new_secret", { path: "/dashboard" });
    return c.html(
      page(
        "Webhooks",
        "webhooks",
        html`<h1>Webhooks</h1><p class="sub">Signed with the Standard Webhooks scheme (svix-* headers), so <span class="mono">resend.webhooks.verify()</span> works.</p>
        ${secret ? html`<div class="secret">Signing secret. Copy it now.<code class="mono">${secret}</code></div>` : ""}
        <form class="card" method="post" action="/dashboard/webhooks">
          <label>Endpoint URL</label><input name="endpoint" type="url" placeholder="https://example.com/webhooks/mailroom" required style="width:100%">
          <label>Events</label><div style="display:flex;flex-wrap:wrap;gap:12px">
          ${EVENT_TYPES.map((t) => html`<label style="margin:0;color:var(--ink)"><input type="checkbox" name="events" value="${t}" checked> ${t}</label>`)}</div>
          <div style="margin-top:14px"><button>Add endpoint</button></div></form>
        ${hooks.length
          ? html`<table><thead><tr><th>Endpoint</th><th>Events</th><th>Status</th><th></th></tr></thead><tbody>
          ${hooks.map((w) => html`<tr><td class="mono">${w.endpoint}</td><td>${(JSON.parse(w.events_json) as string[]).length} events</td><td>${pill(w.status)}</td>
            <td><form method="post" action="/dashboard/webhooks/${w.id}/delete"><button class="danger">Delete</button></form></td></tr>`)}</tbody></table>`
          : ""}
        <h2>Recent deliveries</h2>
        ${deliveries.length
          ? html`<table><thead><tr><th>Event</th><th>Status</th><th>Attempts</th><th>Response</th><th>When</th></tr></thead><tbody>
          ${deliveries.map((d) => html`<tr><td>${d.type}</td><td>${pill(d.status)}</td><td>${d.attempts}</td>
            <td class="mono">${d.last_status_code ?? ""} ${d.last_error ?? ""}</td><td>${ago(d.created_at)}</td></tr>`)}</tbody></table>`
          : html`<div class="empty">No deliveries yet.</div>`}`,
        foot,
      ),
    );
  });

  app.post("/webhooks", async (c) => {
    const f = await c.req.parseBody({ all: true });
    const endpoint = String(f.endpoint ?? "");
    const events = ([] as unknown[]).concat(f.events ?? []).map(String).filter((e) => (EVENT_TYPES as readonly string[]).includes(e));
    if (!/^https?:\/\//.test(endpoint) || !events.length) return c.redirect("/dashboard/webhooks");
    const secret = newSigningSecret();
    db.query("INSERT INTO webhooks (id, endpoint, events_json, secret, created_at) VALUES (?, ?, ?, ?, ?)").run(
      crypto.randomUUID(),
      endpoint,
      JSON.stringify(events),
      secret,
      now(),
    );
    setCookie(c, "mailroom_new_secret", secret, { httpOnly: true, sameSite: "Strict", path: "/dashboard", maxAge: 60 });
    return c.redirect("/dashboard/webhooks");
  });

  app.post("/webhooks/:id/delete", (c) => {
    db.query("DELETE FROM webhooks WHERE id = ?").run(c.req.param("id"));
    return c.redirect("/dashboard/webhooks");
  });

  return app;
}
