import type { Database } from "bun:sqlite";
import { generateKeyPairSync } from "node:crypto";
import { promises as dns } from "node:dns";
import type { Config } from "../config";
import { now } from "../db";

export interface DomainRow {
  id: string;
  name: string;
  status: "not_started" | "pending" | "verified" | "partially_verified" | "failed";
  region: string;
  dkim_selector: string;
  dkim_private_key: string;
  dkim_public_key: string;
  open_tracking: number;
  click_tracking: number;
  record_status: string;
  created_at: string;
  last_checked_at: string | null;
}

export type RecordStatus = "not_started" | "pending" | "verified" | "failed";

export interface DnsRecord {
  record: "DKIM" | "SPF" | "DMARC";
  name: string;
  type: "TXT";
  ttl: "Auto";
  status: RecordStatus;
  value: string;
  required: boolean;
}

export type TxtResolver = (name: string) => Promise<string[][]>;

const DOMAIN_RE = /^(?=.{1,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/i;

export function isValidDomain(name: string) {
  return DOMAIN_RE.test(name);
}

export function generateDkimKeys() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
  };
}

export function createDomain(
  db: Database,
  cfg: Config,
  input: { name: string; region?: string; openTracking?: boolean; clickTracking?: boolean },
): DomainRow {
  const keys = generateDkimKeys();
  const id = crypto.randomUUID();
  db.query(
    `INSERT INTO domains (id, name, status, region, dkim_selector, dkim_private_key, dkim_public_key,
       open_tracking, click_tracking, created_at)
     VALUES (?, ?, 'not_started', ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.name.toLowerCase(),
    input.region ?? "self-hosted",
    cfg.dkimSelector,
    keys.privateKey,
    keys.publicKey,
    input.openTracking ? 1 : 0,
    input.clickTracking ? 1 : 0,
    now(),
  );
  return getDomain(db, id)!;
}

export function getDomain(db: Database, id: string) {
  return db.query<DomainRow, [string]>("SELECT * FROM domains WHERE id = ?").get(id);
}

export function findDomainByName(db: Database, name: string) {
  return db.query<DomainRow, [string]>("SELECT * FROM domains WHERE name = ?").get(name.toLowerCase());
}

export function spfValue(cfg: Config) {
  return `v=spf1 ${cfg.spfMechanism} ~all`;
}

export function domainRecords(d: DomainRow, cfg: Config): DnsRecord[] {
  const st = JSON.parse(d.record_status || "{}") as Record<string, RecordStatus>;
  return [
    {
      record: "DKIM",
      name: `${d.dkim_selector}._domainkey`,
      type: "TXT",
      ttl: "Auto",
      status: st.dkim ?? "not_started",
      value: `v=DKIM1; k=rsa; p=${d.dkim_public_key}`,
      required: true,
    },
    {
      record: "SPF",
      name: "@",
      type: "TXT",
      ttl: "Auto",
      status: st.spf ?? "not_started",
      value: spfValue(cfg),
      required: true,
    },
    {
      record: "DMARC",
      name: "_dmarc",
      type: "TXT",
      ttl: "Auto",
      status: st.dmarc ?? "not_started",
      value: "v=DMARC1; p=none;",
      required: false,
    },
  ];
}

const defaultResolver: TxtResolver = (name) => dns.resolveTxt(name);

async function lookup(resolver: TxtResolver, name: string): Promise<string[] | null> {
  try {
    const rows = await Promise.race([
      resolver(name),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000)),
    ]);
    // A TXT record can be split into 255-byte chunks; providers join them back together.
    return rows.map((chunks) => chunks.join(""));
  } catch {
    return null;
  }
}

const squash = (s: string) => s.replace(/\s+/g, "");

/** Checks the DNS records and stores per-record + overall status. */
export async function verifyDomain(db: Database, cfg: Config, d: DomainRow, resolver: TxtResolver = defaultResolver) {
  const [dkimTxt, rootTxt, dmarcTxt] = await Promise.all([
    lookup(resolver, `${d.dkim_selector}._domainkey.${d.name}`),
    lookup(resolver, d.name),
    lookup(resolver, `_dmarc.${d.name}`),
  ]);

  const dkimOk = !!dkimTxt?.some((v) => squash(v).includes(`p=${d.dkim_public_key}`));
  const spfRecords = (rootTxt ?? []).filter((v) => v.toLowerCase().startsWith("v=spf1"));
  const wanted = cfg.spfMechanism.toLowerCase().split(/\s+/);
  const spfOk = spfRecords.length === 1 && wanted.every((m) => spfRecords[0]!.toLowerCase().split(/\s+/).includes(m));
  const dmarcOk = !!dmarcTxt?.some((v) => v.toLowerCase().startsWith("v=dmarc1"));

  const st: Record<string, RecordStatus> = {
    dkim: dkimOk ? "verified" : "failed",
    spf: spfOk ? "verified" : "failed",
    dmarc: dmarcOk ? "verified" : "not_started",
  };
  const status: DomainRow["status"] = dkimOk && spfOk ? "verified" : dkimOk || spfOk ? "partially_verified" : "failed";
  db.query("UPDATE domains SET status = ?, record_status = ?, last_checked_at = ? WHERE id = ?").run(
    status,
    JSON.stringify(st),
    now(),
    d.id,
  );
  return { status, records: st };
}

export function serializeDomain(d: DomainRow, cfg: Config, withRecords = true) {
  return {
    object: "domain",
    id: d.id,
    name: d.name,
    status: d.status,
    created_at: d.created_at,
    region: d.region,
    open_tracking: !!d.open_tracking,
    click_tracking: !!d.click_tracking,
    ...(withRecords ? { records: domainRecords(d, cfg) } : {}),
  };
}
