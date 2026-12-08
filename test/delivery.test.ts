import { afterEach, describe, expect, test } from "bun:test";
import { SMTPServer } from "smtp-server";
import { getDomain } from "../src/mail/domains";
import { smtpTransport } from "../src/mail/transport";
import { startServer } from "./helpers";

type Srv = Awaited<ReturnType<typeof startServer>>;
const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const f of cleanup.splice(0).reverse()) await f();
});

/** A fake SMTP relay. `respond` decides each recipient's fate. */
async function fakeRelay(respond: (rcpt: string, attempt: number) => number = () => 250) {
  const messages: { rcpts: string[]; data: string }[] = [];
  const attempts = new Map<string, number>();
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["STARTTLS"],
    onRcptTo(addr, _s, cb) {
      const n = (attempts.get(addr.address) ?? 0) + 1;
      attempts.set(addr.address, n);
      const code = respond(addr.address, n);
      if (code === 250) return cb();
      const err = Object.assign(new Error(code >= 500 ? "5.1.1 User unknown" : "4.7.1 Try again later"), { responseCode: code });
      cb(err);
    },
    onData(stream, session, cb) {
      let data = "";
      stream.on("data", (c: Buffer) => (data += c.toString()));
      stream.on("end", () => {
        messages.push({ rcpts: session.envelope.rcptTo.map((r) => r.address), data });
        cb();
      });
    },
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.server.address() as { port: number }).port;
  cleanup.push(() => new Promise<void>((r) => server.close(() => r())));
  return { url: `smtp://127.0.0.1:${port}`, messages };
}

async function withRelay(relay: { url: string }, extra = {}) {
  const srv = await startServer(
    { transport: "smtp", smtpUrl: relay.url, allowUnverifiedDomains: true, retrySchedule: [0.05, 0.05], maxAttempts: 3, ...extra },
    {},
  );
  cleanup.push(() => srv.stop());
  return srv;
}

const events = (srv: Srv, id: string) =>
  srv.db.query<{ type: string }, [string]>("SELECT type FROM email_events WHERE email_id = ? ORDER BY id").all(id).map((r) => r.type);

describe("SMTP relay transport", () => {
  test("relays a DKIM-signed message and marks it sent", async () => {
    const relay = await fakeRelay();
    const srv = await withRelay(relay);
    await srv.call("POST", "/domains", { name: "acme.test" });
    const res = await srv.call("POST", "/emails", {
      from: "Acme <hi@acme.test>",
      to: ["a@example.com"],
      cc: "c@example.com",
      bcc: ["b@example.com"],
      subject: "Relay",
      html: "<p>relay</p>",
    });
    const { id } = (await res.json()) as { id: string };
    await srv.until(() => relay.messages.length === 1);
    expect(relay.messages[0]!.rcpts.sort()).toEqual(["a@example.com", "b@example.com", "c@example.com"]);
    expect(relay.messages[0]!.data).toContain("DKIM-Signature:");
    expect(relay.messages[0]!.data).not.toContain("b@example.com"); // Bcc never appears in headers
    await srv.until(() => events(srv, id).includes("email.sent"));
  });

  test("a 550 rejection becomes email.bounced", async () => {
    const relay = await fakeRelay(() => 550);
    const srv = await withRelay(relay);
    const { id } = (await (
      await srv.call("POST", "/emails", { from: "hi@acme.test", to: "ghost@example.com", subject: "x", text: "x" })
    ).json()) as { id: string };
    await srv.until(() => events(srv, id).includes("email.bounced"));
    const email = (await (await srv.call("GET", `/emails/${id}`)).json()) as { last_event: string };
    expect(email.last_event).toBe("bounced");
  });

  test("a 451 is retried: delivery_delayed, then sent", async () => {
    const relay = await fakeRelay((_r, n) => (n === 1 ? 451 : 250));
    const srv = await withRelay(relay);
    const { id } = (await (
      await srv.call("POST", "/emails", { from: "hi@acme.test", to: "slow@example.com", subject: "x", text: "x" })
    ).json()) as { id: string };
    await srv.until(() => events(srv, id).includes("email.sent"));
    expect(events(srv, id)).toEqual(["email.delivery_delayed", "email.sent"]);
  });

  test("gives up after maxAttempts with email.failed", async () => {
    const relay = await fakeRelay(() => 451);
    const srv = await withRelay(relay);
    const { id } = (await (
      await srv.call("POST", "/emails", { from: "hi@acme.test", to: "never@example.com", subject: "x", text: "x" })
    ).json()) as { id: string };
    await srv.until(() => events(srv, id).includes("email.failed"));
    expect(events(srv, id)).toEqual(["email.delivery_delayed", "email.failed"]);
  });

  test("smtpTransport reports a dead relay as temporary", async () => {
    const t = smtpTransport("smtp://127.0.0.1:1");
    const out = await t.send({ from: "a@b.co", to: "c@d.co", subject: "x", text: "x" }, { from: "a@b.co", to: ["c@d.co"] });
    t.close();
    expect(out.kind).toBe("temporary");
  });
});

describe("domains and authorisation", () => {
  test("unverified domains are rejected until DNS checks pass", async () => {
    const dns = new Map<string, string[][]>();
    const srv = await startServer({ allowUnverifiedDomains: false }, {
      resolveTxt: async (name) => {
        const v = dns.get(name);
        if (!v) throw Object.assign(new Error("ENODATA"), { code: "ENODATA" });
        return v;
      },
    });
    cleanup.push(() => srv.stop());

    const domain = (await (await srv.call("POST", "/domains", { name: "shop.test" })).json()) as {
      id: string;
      records: { record: string; name: string; value: string }[];
    };
    const send = () => srv.call("POST", "/emails", { from: "hi@shop.test", to: "a@example.com", subject: "x", text: "x" });

    let res = await send();
    expect(res.status).toBe(403);
    expect(((await res.json()) as { message: string }).message).toContain("not verified");

    // Only DKIM published → partially verified, still blocked.
    const dkim = domain.records.find((r) => r.record === "DKIM")!;
    const pub = dkim.value;
    dns.set("mailroom._domainkey.shop.test", [[pub.slice(0, 200), pub.slice(200)]]); // split TXT strings, like real DNS
    await srv.call("POST", `/domains/${domain.id}/verify`);
    expect(getDomain(srv.db, domain.id)!.status).toBe("partially_verified");
    expect((await send()).status).toBe(403);

    dns.set("shop.test", [["v=spf1 a mx ~all"]]);
    await srv.call("POST", `/domains/${domain.id}/verify`);
    const after = (await (await srv.call("GET", `/domains/${domain.id}`)).json()) as { status: string; records: { status: string }[] };
    expect(after.status).toBe("verified");
    expect(after.records.map((r) => r.status)).toEqual(["verified", "verified", "not_started"]);
    expect((await send()).status).toBe(200);
  });

  test("auth errors", async () => {
    const srv = await startServer();
    cleanup.push(() => srv.stop());
    const none = await fetch(`${srv.base}/emails`);
    expect(none.status).toBe(401);
    expect(((await none.json()) as { name: string }).name).toBe("missing_api_key");
    const bad = await fetch(`${srv.base}/emails`, { headers: { authorization: "Bearer mr_nope" } });
    expect(bad.status).toBe(403);
  });

  test("rate limiting returns 429 with ratelimit headers", async () => {
    const srv = await startServer({ rateLimitPerSecond: 2 });
    cleanup.push(() => srv.stop());
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await srv.call("GET", "/domains")).status);
    expect(codes).toContain(429);
    const res = await srv.call("GET", "/domains");
    expect(res.headers.get("ratelimit-limit")).toBe("2");
  });
});

describe("open and click tracking", () => {
  test("pixel and signed redirect record events; tampered links are refused", async () => {
    const srv = await startServer();
    cleanup.push(() => srv.stop());
    const d = (await (await srv.call("POST", "/domains", { name: "track.test", open_tracking: true, click_tracking: true })).json()) as { id: string };
    expect(d.id).toBeTruthy();
    const { id } = (await (
      await srv.call("POST", "/emails", {
        from: "hi@track.test",
        to: "reader@example.com",
        subject: "Tracked",
        html: '<html><body><a href="https://example.com/pricing?a=1&amp;b=2">Pricing</a> <a href="mailto:x@y.z">mail</a></body></html>',
      })
    ).json()) as { id: string };
    await srv.until(() => events(srv, id).includes("email.delivered"));
    const raw = srv.db.query<{ raw: string }, [string]>("SELECT raw FROM emails WHERE id = ?").get(id)!.raw;
    const decoded = raw.replace(/=\r?\n/g, "").replace(/=3D/g, "=");

    const pixel = decoded.match(/src="(http[^"]+\/t\/o\/[^"]+\.gif)"/)![1]!;
    const link = decoded.match(/href="(http[^"]+\/t\/c\/[^"]+)"/)![1]!.replaceAll("&amp;", "&");
    expect(decoded).toContain('href="mailto:x@y.z"');

    expect((await fetch(pixel)).headers.get("content-type")).toBe("image/gif");
    const click = await fetch(link, { redirect: "manual" });
    expect(click.status).toBe(302);
    expect(click.headers.get("location")).toBe("https://example.com/pricing?a=1&b=2");
    const tampered = await fetch(link.replace("pricing", "evil"), { redirect: "manual" });
    expect(tampered.status).toBe(400);

    expect(events(srv, id)).toEqual(["email.sent", "email.delivered", "email.opened", "email.clicked"]);
  });
});

describe("direct MX transport", () => {
  test("groups recipients by domain and walks MX hosts by priority", async () => {
    const relay = await fakeRelay((rcpt) => (rcpt.startsWith("nobody@") ? 550 : 250));
    const port = Number(relay.url.split(":").pop());
    const { mxTransport } = await import("../src/mail/transport");
    const { loadConfig } = await import("../src/config");
    const lookups: string[] = [];
    const t = mxTransport(
      loadConfig({}, { ehloName: "mail.acme.test" }),
      async (domain) => {
        lookups.push(domain);
        // ::1 refuses (the relay only listens on IPv4) and has the better priority; delivery falls through to 127.0.0.1.
        return [
          { exchange: "127.0.0.1", priority: 20 },
          { exchange: "::1", priority: 10 },
        ];
      },
      port,
    );
    const out = await t.send(
      { from: "hi@acme.test", to: ["a@one.test", "b@two.test", "nobody@two.test"], subject: "mx", text: "mx" },
      { from: "hi@acme.test", to: ["a@one.test", "b@two.test", "nobody@two.test"] },
    );
    expect(lookups.sort()).toEqual(["one.test", "two.test"]);
    expect(out.kind).toBe("delivered");
    expect(relay.messages.map((m) => m.rcpts).flat().sort()).toEqual(["a@one.test", "b@two.test"]);
  }, 20000);
});

describe("error messages", () => {
  test("missing and malformed fields are named", async () => {
    const srv = await startServer();
    cleanup.push(() => srv.stop());
    const missing = (await (await srv.call("POST", "/emails", { from: "a@acme.test", subject: "x", text: "x" })).json()) as {
      name: string;
      message: string;
    };
    expect(missing).toMatchObject({ name: "missing_required_field", message: "Missing `to` field." });
    const bad = (await (await srv.call("POST", "/emails", { from: "a@acme.test", to: ["nope"], subject: "x", text: "x" })).json()) as {
      message: string;
    };
    expect(bad.message).toContain("valid email address");
  });
});
