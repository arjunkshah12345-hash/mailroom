import { expect, test } from "bun:test";
import { dkimVerify } from "mailauth/lib/dkim/verify";
import { startServer } from "./helpers";

test("DKIM signatures verify against the published DNS record", async () => {
  const srv = await startServer();
  try {
    const domain = (await (await srv.call("POST", "/domains", { name: "signed.test" })).json()) as {
      records: { record: string; name: string; value: string }[];
    };
    const dkim = domain.records.find((r) => r.record === "DKIM")!;
    const { id } = (await (
      await srv.call("POST", "/emails", {
        from: "Signed <hi@signed.test>",
        to: "a@example.com",
        subject: "Signed ✓",
        html: "<p>body with ünïcode</p>",
        text: "body",
      })
    ).json()) as { id: string };
    const raw: string = await srv.until(
      () => srv.db.query<{ raw: string | null }, [string]>("SELECT raw FROM emails WHERE id = ?").get(id)?.raw ?? "",
    );

    const resolver = async (name: string, type: string) => {
      if (type === "TXT" && name === `${dkim.name}.signed.test`) return [[dkim.value]];
      throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
    };
    const result = await dkimVerify(Buffer.from(raw), { resolver });
    expect(result.results[0]?.status.result).toBe("pass");

    const tampered = await dkimVerify(Buffer.from(raw.replace("To: a@example.com", "To: attacker@example.com")), { resolver });
    expect(tampered.results[0]?.status.result).not.toBe("pass");
  } finally {
    await srv.stop();
  }
});
