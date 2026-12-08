import type { Database } from "bun:sqlite";
import { Hono } from "hono";
import { apiRoutes } from "./api";
import { RateLimiter } from "./auth";
import type { Config } from "./config";
import { dashboardRoutes } from "./dashboard/routes";
import { openDb } from "./db";
import type { TxtResolver } from "./mail/domains";
import { getEmail, recordEvent } from "./mail/emails";
import { checkSig, PIXEL, trackingSecret } from "./mail/tracking";
import { createTransport, type Transport } from "./mail/transport";
import { Worker } from "./mail/worker";

export interface AppOptions {
  db?: Database;
  transport?: Transport;
  resolveTxt?: TxtResolver;
  fetchImpl?: typeof fetch;
}

export function createApp(cfg: Config, opts: AppOptions = {}) {
  const db = opts.db ?? openDb(cfg.databasePath);
  const transport = opts.transport ?? createTransport(cfg);
  const worker = new Worker(db, cfg, transport, opts.fetchImpl);
  const limiter = new RateLimiter(cfg.rateLimitPerSecond);
  const app = new Hono();

  app.get("/health", (c) => c.json({ ok: true, transport: cfg.transport }));

  // Open pixel: /t/o/:emailId/:sig.gif
  app.get("/t/o/:id/:sig", (c) => {
    const id = c.req.param("id");
    const s = c.req.param("sig").replace(/\.gif$/, "");
    const e = getEmail(db, id);
    if (e && checkSig(trackingSecret(db), s, id)) {
      recordEvent(db, e, "email.opened", {
        open: { ipAddress: c.req.header("x-forwarded-for") ?? null, userAgent: c.req.header("user-agent") ?? null, timestamp: new Date().toISOString() },
      });
    }
    return c.body(PIXEL, 200, { "content-type": "image/gif", "cache-control": "no-store, max-age=0" });
  });

  // Click redirect: /t/c/:emailId?u=<url>&s=<sig>. The signature stops this from being an open redirect.
  app.get("/t/c/:id", (c) => {
    const id = c.req.param("id");
    const url = c.req.query("u") ?? "";
    const s = c.req.query("s") ?? "";
    if (!/^https?:\/\//.test(url) || !checkSig(trackingSecret(db), s, id, url)) return c.text("Invalid link", 400);
    const e = getEmail(db, id);
    if (e) {
      recordEvent(db, e, "email.clicked", {
        click: {
          link: url,
          ipAddress: c.req.header("x-forwarded-for") ?? null,
          userAgent: c.req.header("user-agent") ?? null,
          timestamp: new Date().toISOString(),
        },
      });
    }
    return c.redirect(url, 302);
  });

  app.route("/dashboard", dashboardRoutes({ db, cfg, resolveTxt: opts.resolveTxt }));
  app.get("/", (c) => c.redirect("/dashboard"));
  app.route("/", apiRoutes({ db, cfg, limiter, resolveTxt: opts.resolveTxt }));

  return { app, db, worker };
}
