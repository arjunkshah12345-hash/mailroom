export type TransportKind = "log" | "smtp" | "mx";

export interface Config {
  port: number;
  databasePath: string;
  publicUrl: string;
  transport: TransportKind;
  smtpUrl?: string;
  /** Hostname used in EHLO and in the default SPF record for direct MX delivery. */
  ehloName: string;
  /** Extra SPF mechanism the domain must authorise, e.g. "include:amazonses.com". */
  spfMechanism: string;
  dkimSelector: string;
  adminPassword?: string;
  allowUnverifiedDomains: boolean;
  rateLimitPerSecond: number;
  workerConcurrency: number;
  maxAttempts: number;
  pollIntervalMs: number;
  /** Seconds to wait before each retry of a temporarily failed send. */
  retrySchedule: number[];
  /** Seconds to wait before each retry of a failed webhook delivery. */
  webhookRetrySchedule: number[];
}

function bool(v: string | undefined, fallback: boolean) {
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export function loadConfig(env: Record<string, string | undefined> = process.env, overrides: Partial<Config> = {}): Config {
  const transport = (env.MAILROOM_TRANSPORT ?? (env.SMTP_URL ? "smtp" : "log")) as TransportKind;
  if (!["log", "smtp", "mx"].includes(transport)) {
    throw new Error(`MAILROOM_TRANSPORT must be log, smtp or mx (got "${transport}")`);
  }
  if (transport === "smtp" && !env.SMTP_URL && !overrides.smtpUrl) {
    throw new Error("MAILROOM_TRANSPORT=smtp needs SMTP_URL, e.g. smtps://user:pass@email-smtp.us-east-1.amazonaws.com:465");
  }
  const port = Number(env.PORT ?? 3000);
  const ehloName = env.MAILROOM_EHLO_NAME ?? "localhost";
  const cfg: Config = {
    port,
    databasePath: env.DATABASE_PATH ?? "./data/mailroom.db",
    publicUrl: (env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ""),
    transport,
    smtpUrl: env.SMTP_URL,
    ehloName,
    spfMechanism: env.SPF_MECHANISM ?? (transport === "mx" ? `a:${ehloName}` : "a mx"),
    dkimSelector: env.DKIM_SELECTOR ?? "mailroom",
    adminPassword: env.ADMIN_PASSWORD || undefined,
    allowUnverifiedDomains: bool(env.ALLOW_UNVERIFIED_DOMAINS, transport === "log"),
    rateLimitPerSecond: Number(env.RATE_LIMIT_PER_SECOND ?? 10),
    workerConcurrency: Number(env.WORKER_CONCURRENCY ?? 4),
    maxAttempts: Number(env.MAX_ATTEMPTS ?? 6),
    pollIntervalMs: Number(env.POLL_INTERVAL_MS ?? 500),
    retrySchedule: [60, 300, 1800, 7200, 21600],
    webhookRetrySchedule: [5, 300, 1800, 7200, 18000, 36000],
  };
  return { ...cfg, ...overrides };
}
