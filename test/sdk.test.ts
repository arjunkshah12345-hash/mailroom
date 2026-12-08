/**
 * Drives Mailroom with the official `resend` npm SDK. The only change an app needs
 * is RESEND_BASE_URL pointing at Mailroom.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Resend as ResendType } from "resend";
import { startServer, webhookSink } from "./helpers";

let srv: Awaited<ReturnType<typeof startServer>>;
let resend: ResendType;

beforeAll(async () => {
  srv = await startServer();
  process.env.RESEND_BASE_URL = srv.base;
  const { Resend } = await import("resend");
  resend = new Resend(srv.token);
});
afterAll(() => srv.stop());

const lastEvent = async (id: string) => (await resend.emails.get(id)).data?.last_event;

describe("emails via the Resend SDK", () => {
  test("send → queued → delivered, with DKIM-signed MIME", async () => {
    const domain = await resend.domains.create({ name: "acme.test" });
    expect(domain.error).toBeNull();

    const { data, error } = await resend.emails.send({
      from: "Acme <hello@acme.test>",
      to: ["delivered@example.com"],
      subject: "Hello world",
      html: "<p>Hi <strong>there</strong></p>",
      text: "Hi there",
      tags: [{ name: "category", value: "welcome" }],
      headers: { "X-Campaign": "launch" },
    });
    expect(error).toBeNull();
    expect(data!.id).toMatch(/^[0-9a-f-]{36}$/);

    await srv.until(async () => (await lastEvent(data!.id)) === "delivered");
    const email = (await resend.emails.get(data!.id)).data!;
    expect(email.subject).toBe("Hello world");
    expect(email.to).toEqual(["delivered@example.com"]);
    expect(email.tags).toEqual([{ name: "category", value: "welcome" }]);

    const raw = srv.db.query<{ raw: string }, [string]>("SELECT raw FROM emails WHERE id = ?").get(data!.id)!.raw;
    expect(raw).toContain("DKIM-Signature: v=1; a=rsa-sha256");
    expect(raw).toContain("d=acme.test");
    expect(raw).toContain("s=mailroom");
    expect(raw).toContain("X-Campaign: launch");
    expect(raw).toContain(`Message-ID: <${data!.id}@acme.test>`);
  });

  test("attachments are encoded into the message", async () => {
    const { data, error } = await resend.emails.send({
      from: "hello@acme.test",
      to: "a@example.com",
      subject: "With file",
      text: "see attached",
      attachments: [{ filename: "hello.txt", content: Buffer.from("hello attachment") }],
    });
    expect(error).toBeNull();
    await srv.until(async () => (await lastEvent(data!.id)) === "delivered");
    const raw = srv.db.query<{ raw: string }, [string]>("SELECT raw FROM emails WHERE id = ?").get(data!.id)!.raw;
    expect(raw).toContain('filename=hello.txt');
    expect(raw).toContain(Buffer.from("hello attachment").toString("base64"));
  });

  test("batch send", async () => {
    const { data, error } = await resend.batch.send([
      { from: "hello@acme.test", to: "one@example.com", subject: "1", text: "one" },
      { from: "hello@acme.test", to: "two@example.com", subject: "2", text: "two" },
    ]);
    expect(error).toBeNull();
    expect(data!.data).toHaveLength(2);
  });

  test("schedule, reschedule and cancel", async () => {
    const { data } = await resend.emails.send({
      from: "hello@acme.test",
      to: "later@example.com",
      subject: "Later",
      text: "later",
      scheduledAt: "in 1 hour",
    });
    expect(await lastEvent(data!.id)).toBe("scheduled");
    const upd = await resend.emails.update({ id: data!.id, scheduledAt: new Date(Date.now() + 7200_000).toISOString() });
    expect(upd.error).toBeNull();
    const cancel = await resend.emails.cancel(data!.id);
    expect(cancel.error).toBeNull();
    expect(await lastEvent(data!.id)).toBe("canceled");
  });

  test("list emails", async () => {
    const { data, error } = await resend.emails.list({ limit: 2 });
    expect(error).toBeNull();
    expect(data!.data).toHaveLength(2);
    expect(data!.has_more).toBe(true);
  });

  test("validation errors come back in Resend's shape", async () => {
    const { error } = await resend.emails.send({ from: "nope", to: "a@example.com", subject: "x", text: "x" });
    expect(error?.name).toBe("validation_error");
    const missing = await resend.emails.send({ from: "hello@acme.test", to: "a@example.com", subject: "x" } as never);
    expect(missing.error?.name).toBe("validation_error");
  });

  test("idempotency key returns the original email", async () => {
    const body = { from: "hello@acme.test", to: "idem@example.com", subject: "Once", text: "once" };
    const a = await resend.emails.send(body, { idempotencyKey: "order-42" });
    const b = await resend.emails.send(body, { idempotencyKey: "order-42" });
    expect(b.data!.id).toBe(a.data!.id);
    const c = await resend.emails.send({ ...body, subject: "Different" }, { idempotencyKey: "order-42" });
    expect(c.error?.name).toBe("invalid_idempotent_request");
  });
});

describe("domains, keys and webhooks via the SDK", () => {
  test("domain create returns DKIM, SPF and DMARC records", async () => {
    const { data } = await resend.domains.create({ name: "news.example.org" });
    const dkim = data!.records.find((r) => r.record === "DKIM")!;
    expect(dkim.name).toBe("mailroom._domainkey");
    expect(dkim.value).toMatch(/^v=DKIM1; k=rsa; p=MII/);
    const list = await resend.domains.list();
    expect(list.data!.data.map((d) => d.name)).toContain("news.example.org");
    const del = await resend.domains.remove(data!.id);
    expect(del.error).toBeNull();
  });

  test("api keys", async () => {
    const created = await resend.apiKeys.create({ name: "ci", permission: "sending_access" });
    expect(created.data!.token).toMatch(/^mr_/);
    const list = await resend.apiKeys.list();
    expect(list.data!.data.map((k) => k.name)).toContain("ci");

    // A sending-only key can send but not read.
    const { Resend } = await import("resend");
    const sender = new Resend(created.data!.token);
    const sent = await sender.emails.send({ from: "hello@acme.test", to: "x@example.com", subject: "s", text: "s" });
    expect(sent.error).toBeNull();
    const read = await sender.emails.get(sent.data!.id);
    expect(read.error?.name).toBe("restricted_api_key");

    expect((await resend.apiKeys.remove(created.data!.id)).error).toBeNull();
    const revoked = await sender.emails.send({ from: "hello@acme.test", to: "x@example.com", subject: "s", text: "s" });
    expect(revoked.error?.name).toBe("invalid_api_key");
  });

  test("webhooks are signed so resend.webhooks.verify() accepts them", async () => {
    const sink = webhookSink();
    const hook = await resend.webhooks.create({ endpoint: sink.url, events: ["email.sent", "email.delivered"] });
    expect(hook.error).toBeNull();
    const secret = hook.data!.signing_secret;

    const { data } = await resend.emails.send({ from: "hello@acme.test", to: "hook@example.com", subject: "Hook", text: "x" });
    const mine = () => sink.received.filter((r) => JSON.parse(r.body).data.email_id === data!.id);
    await srv.until(() => mine().length >= 2);
    expect(mine().map((r) => JSON.parse(r.body).type)).toEqual(["email.sent", "email.delivered"]);

    for (const r of mine()) {
      const verified = resend.webhooks.verify({
        payload: r.body,
        headers: { id: r.headers["svix-id"]!, timestamp: r.headers["svix-timestamp"]!, signature: r.headers["svix-signature"]! },
        webhookSecret: secret,
      }) as { data: { email_id: string } };
      expect(verified.data.email_id).toBe(data!.id);
    }
    expect(() =>
      resend.webhooks.verify({
        payload: mine()[0]!.body.replace("Hook", "Hacked"),
        headers: {
          id: mine()[0]!.headers["svix-id"]!,
          timestamp: mine()[0]!.headers["svix-timestamp"]!,
          signature: mine()[0]!.headers["svix-signature"]!,
        },
        webhookSecret: secret,
      }),
    ).toThrow();
    sink.stop();
  });
});
