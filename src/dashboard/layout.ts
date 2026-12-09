import { html, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";

type Html = HtmlEscapedString | Promise<HtmlEscapedString>;

const CSS = `
:root{--bg:#09090b;--panel:#111113;--line:#232327;--ink:#ededef;--dim:#8b8b93;--accent:#e8e8ea;--ok:#3ecf8e;--warn:#f5a524;--bad:#f0525c;--info:#6aa6ff}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 ui-sans-serif,-apple-system,"Inter",system-ui,sans-serif}
a{color:inherit;text-decoration:none}a:hover{text-decoration:underline}
.shell{display:grid;grid-template-columns:220px 1fr;min-height:100vh}
nav{border-right:1px solid var(--line);padding:20px 14px;position:sticky;top:0;height:100vh}
nav .brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:15px;padding:4px 10px 22px}
nav .brand i{width:22px;height:22px;border-radius:6px;background:linear-gradient(135deg,#fff,#7c7c85);display:block}
nav a{display:block;padding:7px 10px;border-radius:7px;color:var(--dim)}nav a:hover{background:#18181b;color:var(--ink);text-decoration:none}
nav a.on{background:#1a1a1e;color:var(--ink)}
nav .foot{position:absolute;bottom:18px;left:24px;right:24px;color:var(--dim);font-size:12px}
main{padding:34px 44px;max-width:1180px}
h1{font-size:24px;font-weight:600;margin:0 0 4px;letter-spacing:-.01em}h2{font-size:15px;font-weight:600;margin:28px 0 10px}
.sub{color:var(--dim);margin:0 0 24px}
table{width:100%;border-collapse:collapse;border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-weight:500;color:var(--dim);background:var(--panel);font-size:12px;text-transform:uppercase;letter-spacing:.04em}
tr:last-child td{border-bottom:0}tbody tr:hover{background:#0f0f12}
.mono{font-family:ui-monospace,"JetBrains Mono",SFMono-Regular,Menlo,monospace;font-size:12.5px}
.pill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;border:1px solid var(--line);color:var(--dim);white-space:nowrap}
.pill.ok{color:var(--ok);border-color:#1f4d3a;background:#0d1f17}.pill.warn{color:var(--warn);border-color:#4d3a12;background:#1f170a}
.pill.bad{color:var(--bad);border-color:#4d1f23;background:#1f0d0f}.pill.info{color:var(--info);border-color:#1d3355;background:#0c1524}
.card{border:1px solid var(--line);border-radius:10px;background:var(--panel);padding:18px 20px;margin-bottom:16px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.kv{display:grid;grid-template-columns:120px 1fr;gap:6px 14px}.kv div:nth-child(odd){color:var(--dim)}
form.inline{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
input,select,textarea{background:#0c0c0e;border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:8px 10px;font:inherit}
textarea{width:100%;min-height:160px;font-family:ui-monospace,Menlo,monospace;font-size:12.5px}
label{display:block;color:var(--dim);font-size:12px;margin:12px 0 5px}
button,.btn{background:var(--accent);color:#09090b;border:0;border-radius:8px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer}
button.ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}button.danger{background:transparent;color:var(--bad);border:1px solid #4d1f23}
.secret{border:1px solid #1f4d3a;background:#0d1f17;border-radius:10px;padding:14px 16px;margin-bottom:18px}
.secret code{display:block;margin-top:8px;word-break:break-all}
.timeline{list-style:none;padding:0;margin:0}.timeline li{display:flex;gap:12px;padding:7px 0;border-bottom:1px dashed var(--line)}
.timeline li:last-child{border:0}.timeline time{color:var(--dim);min-width:180px;flex:none}
.timeline .data{min-width:0;flex:1;overflow-wrap:anywhere;color:var(--dim)}
.grid2>*{min-width:0}
iframe.preview{width:100%;height:520px;border:1px solid var(--line);border-radius:10px;background:#fff}
pre{white-space:pre-wrap;word-break:break-all;background:#0c0c0e;border:1px solid var(--line);border-radius:10px;padding:14px;max-height:420px;overflow:auto}
.empty{border:1px dashed var(--line);border-radius:10px;padding:40px;text-align:center;color:var(--dim)}
.login{max-width:340px;margin:16vh auto}
`;

const NAV = [
  ["emails", "Emails"],
  ["send", "Send test"],
  ["domains", "Domains"],
  ["api-keys", "API Keys"],
  ["webhooks", "Webhooks"],
] as const;

export function page(title: string, active: string, body: Html, foot = "") {
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Mailroom</title><style>${raw(CSS)}</style></head>
<body><div class="shell">
<nav><div class="brand"><i></i>Mailroom</div>
${NAV.map(([href, label]) => html`<a class="${active === href ? "on" : ""}" href="/dashboard/${href}">${label}</a>`)}
<form method="post" action="/dashboard/logout" style="margin-top:14px"><button class="ghost" style="width:100%">Log out</button></form>
<div class="foot">${foot}</div></nav>
<main>${body}</main></div></body></html>`;
}

export function bare(title: string, body: Html) {
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Mailroom</title><style>${raw(CSS)}</style></head><body>${body}</body></html>`;
}

const TONE: Record<string, string> = {
  delivered: "ok",
  verified: "ok",
  opened: "ok",
  clicked: "ok",
  enabled: "ok",
  sent: "info",
  queued: "info",
  scheduled: "info",
  pending: "warn",
  delivery_delayed: "warn",
  partially_verified: "warn",
  not_started: "",
  bounced: "bad",
  failed: "bad",
  canceled: "",
  disabled: "",
};

export const pill = (s: string) => html`<span class="pill ${TONE[s] ?? ""}">${s.replaceAll("_", " ")}</span>`;

export function ago(iso: string | null) {
  if (!iso) return "—";
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 0) return `in ${Math.ceil(-s / 60)} min`;
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toISOString().slice(0, 16).replace("T", " ");
}
