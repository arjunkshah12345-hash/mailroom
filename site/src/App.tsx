import { useEffect, useState } from "react";
import { DitheredImage } from "@ditherkit/react";
import { HeroBackground } from "@/components/hero-background";
import { GradientText } from "@/components/gradient-text";
import { GradientBorder } from "@/components/gradient-border";
import { RadialGlow } from "@/components/radial-glow";
import { DitherGlobe } from "@/components/dithercn/dither-globe";
import { ScrambleText } from "@/components/dithercn/scramble-text";
import { DitherNumber } from "@/components/dithercn/dither-number";
import { DitherText } from "@/components/dithercn/dither-text";
import { DitherFade } from "@/components/dithercn/dither-fade";
import { DitherButton } from "@/components/dithercn/dither-button";
import { Beams } from "@/components/dithercn/beams";
import { AsciiBox } from "@/components/ascii/ascii-box";
import { Badge } from "@/components/ascii-ui/badge";
import { Kbd } from "@/components/ascii-ui/kbd";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ascii-ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ascii-ui/accordion";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ascii-ui/table";
import { Code } from "@/site/code";
import { REPO, useCopy, useInView, useRevealAll, useTicker } from "@/site/hooks";

const CLONE = "git clone https://github.com/arjunkshah12345-hash/mailroom && cd mailroom && bun install && bun start";

/* ------------------------------------------------------------------ nav */
function Nav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
        scrolled ? "border-b border-white/5 bg-background/70 backdrop-blur-xl" : ""
      }`}
    >
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <a href="#top" className="flex items-center gap-2.5 font-medium tracking-tight">
          <Logo /> mailroom
        </a>
        <div className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          <a className="transition hover:text-foreground" href="#drop-in">Drop-in</a>
          <a className="transition hover:text-foreground" href="#pipeline">How it works</a>
          <a className="transition hover:text-foreground" href="#features">Features</a>
          <a className="transition hover:text-foreground" href="#faq">FAQ</a>
        </div>
        <a
          href={REPO}
          className="group flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-1.5 text-sm transition hover:border-white/25 hover:bg-white/[0.06]"
        >
          <GitHubIcon /> Star on GitHub
        </a>
      </nav>
    </header>
  );
}

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#f3f1ec" />
      <path d="M7 11h18v11H7z" fill="none" stroke="#08080a" strokeWidth="2.2" />
      <path d="M7 11l9 7 9-7" fill="none" stroke="#ff7a2f" strokeWidth="2.2" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/* ----------------------------------------------------------------- hero */
const LOG: [string, string, string][] = [
  ["→", "POST /emails", "200  { id: \"4f1c9a…\" }"],
  ["·", "queued", "0 ms"],
  ["·", "dkim", "signed  d=acme.com  s=mailroom"],
  ["·", "transport", "smtp relay  250 2.0.0 OK"],
  ["✓", "email.sent", "→ your webhook  200"],
  ["✓", "email.delivered", "→ your webhook  200"],
  ["◉", "email.opened", "pixel  /t/o/4f1c9a…"],
];

function Terminal() {
  const [ref, seen] = useInView<HTMLDivElement>();
  const step = useTicker(seen, 650, LOG.length + 5);
  return (
    <div ref={ref} className="relative">
      <GradientBorder
        radius={18}
        borderWidth={1}
        colors={["#ff7a2f", "#8f7bff", "#2a2a33", "#ff7a2f"]}
        speed={0.6}
        className="rounded-[18px]"
      >
        <div className="overflow-hidden rounded-[17px] bg-[#0b0b0e]/95 text-left shadow-2xl shadow-black/60 backdrop-blur">
          <div className="flex items-center gap-2 border-b border-white/5 px-4 py-3">
            <span className="size-2.5 rounded-full bg-white/10" />
            <span className="size-2.5 rounded-full bg-white/10" />
            <span className="size-2.5 rounded-full bg-white/10" />
            <span className="ml-3 font-mono text-xs text-ascii-comment">~/acme — send.ts</span>
          </div>
          <Code
            diff
            className="pt-4"
            code={[
              ` import { Resend } from "resend";`,
              ` `,
              `-// RESEND_BASE_URL=https://api.resend.com`,
              `+// RESEND_BASE_URL=https://mail.acme.com`,
              ` const resend = new Resend(process.env.MAILROOM_KEY);`,
              ` await resend.emails.send({ from, to, subject, html });`,
            ].join("\n")}
          />
          <div className="mt-3 border-t border-white/5 px-5 py-4 font-mono text-[12.5px] leading-[1.9]">
            {LOG.map(([icon, k, v], i) => (
              <div
                key={k}
                className="grid grid-cols-[1.2rem_9.5rem_1fr] transition-all duration-500"
                style={{ opacity: i < step ? 1 : 0, transform: i < step ? "none" : "translateY(6px)" }}
              >
                <span className={icon === "✓" ? "text-[#7fd6c2]" : icon === "◉" ? "text-signal" : "text-ascii-comment"}>{icon}</span>
                <span className="text-foreground/90">{k}</span>
                <span className="truncate text-ascii-soft">{v}</span>
              </div>
            ))}
            <div className="mt-1 text-ascii-comment">
              $ <span className="caret inline-block h-3.5 w-2 translate-y-0.5 bg-foreground/70" />
            </div>
          </div>
        </div>
      </GradientBorder>
    </div>
  );
}

function CopyCommand({ cmd, short }: { cmd: string; short: string }) {
  const { copied, copy } = useCopy();
  return (
    <button
      onClick={() => copy(cmd)}
      className="group flex max-w-full items-center gap-3 rounded-xl border border-white/10 bg-black/40 px-4 py-3 font-mono text-[13px] text-foreground/90 backdrop-blur transition hover:border-white/25"
      title="Copy to clipboard"
    >
      <span className="text-signal">$</span>
      <span className="truncate">{short}</span>
      <span className="ml-2 shrink-0 text-xs text-ascii-comment transition group-hover:text-foreground">
        {copied === cmd ? "copied ✓" : "copy"}
      </span>
    </button>
  );
}

function Hero() {
  return (
    <HeroBackground
      id="top"
      kind="mesh"
      colors={["#0b0710", "#ff7a2f", "#5b45ff", "#08080a"]}
      background="#08080a"
      speed={0.35}
      grain={0.35}
      warp={0.6}
      dither={{ enabled: true, cell: 3, levels: 5 }}
      className="min-h-[100svh] px-6 pb-24 pt-36"
    >
      <div className="mx-auto grid w-full max-w-6xl items-center gap-14 text-left lg:grid-cols-[1.05fr_1fr]">
        <div>
          <a
            href={REPO}
            className="reveal mb-8 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1 text-xs text-foreground/80 backdrop-blur transition hover:border-white/25"
          >
            <span className="rounded-full bg-signal px-1.5 py-px font-mono text-[10px] font-semibold text-black">v0.1</span>
            Open source · MIT · Resend-compatible
            <span className="text-ascii-comment">→</span>
          </a>
          <h1 className="reveal text-[clamp(2.8rem,6.4vw,5.6rem)] font-medium leading-[0.95] tracking-[-0.045em]" style={{ transitionDelay: "80ms" }}>
            Email infra
            <br />
            <span className="text-foreground/45">you actually</span>{" "}
            <GradientText kind="linear-flow" colors={["#ff7a2f", "#ffd2b0", "#8f7bff"]} speed={0.8}>
              own.
            </GradientText>
          </h1>
          <p className="reveal mt-7 max-w-xl text-lg leading-relaxed text-foreground/70" style={{ transitionDelay: "160ms" }}>
            Mailroom is an open-source email API that speaks Resend's API. Keep the SDK you already use, point it at your own server, and get DKIM, retries, signed
            webhooks, tracking and a dashboard from a single Bun process.
          </p>
          <div className="reveal mt-9 flex flex-wrap items-center gap-3" style={{ transitionDelay: "240ms" }}>
            <a href={REPO}>
              <DitherButton color="orange" size="lg" bloom="high">
                Self-host in 60 seconds
              </DitherButton>
            </a>
            <CopyCommand cmd={CLONE} short="git clone …/mailroom && bun start" />
          </div>
          <div className="reveal mt-10 flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-ascii-comment" style={{ transitionDelay: "320ms" }}>
            <span>bun + sqlite</span>
            <span>·</span>
            <span>1 env var to switch</span>
            <span>·</span>
            <span>22 end-to-end tests</span>
          </div>
        </div>
        <div className="reveal" style={{ transitionDelay: "200ms" }}>
          <Terminal />
        </div>
      </div>
    </HeroBackground>
  );
}

/* ------------------------------------------------------------- marquee */
const WORKS = ["resend node sdk", "react-email", "curl", "fetch", "Amazon SES", "Postmark", "Mailgun", "Postfix", "any SMTP relay", "direct MX", "docker", "bun"];
function Marquee() {
  return (
    <section className="relative border-y border-white/5 py-6">
      <p className="mb-5 text-center font-mono text-[11px] uppercase tracking-[0.25em] text-ascii-comment">
        speaks the same API · relays through anything
      </p>
      <div className="relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
        <div className="marquee-track flex w-max gap-12 whitespace-nowrap font-mono text-sm text-foreground/55" style={{ animation: "marquee 38s linear infinite" }}>
          {[...WORKS, ...WORKS].map((w, i) => (
            <span key={i} className="flex items-center gap-12">
              {w} <span className="text-signal/60">+</span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- drop-in */
const SNIPPETS: Record<string, string> = {
  node: `import { Resend } from "resend";

// RESEND_BASE_URL=https://mail.acme.com  ← the only change
const resend = new Resend(process.env.MAILROOM_KEY);

const { data, error } = await resend.emails.send({
  from: "Acme <hello@acme.com>",
  to: ["jane@example.com"],
  subject: "Your receipt #1042",
  react: <Receipt order={order} />,
  scheduledAt: "in 10 min",
}, { idempotencyKey: \`receipt-\${order.id}\` });`,
  curl: `curl -X POST https://mail.acme.com/emails \\
  -H "Authorization: Bearer $MAILROOM_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: receipt-1042" \\
  -d '{
    "from": "Acme <hello@acme.com>",
    "to": "jane@example.com",
    "subject": "Your receipt #1042",
    "html": "<p>Thanks for your order</p>"
  }'`,
  webhooks: `// Standard Webhooks signatures, the same scheme Resend uses
export async function POST(req: Request) {
  const payload = await req.text();
  const event = resend.webhooks.verify({
    payload,
    headers: {
      id: req.headers.get("svix-id"),
      timestamp: req.headers.get("svix-timestamp"),
      signature: req.headers.get("svix-signature"),
    },
    webhookSecret: process.env.MAILROOM_WEBHOOK_SECRET,
  });
  if (event.type === "email.bounced") await suppress(event.data.to);
}`,
  docker: `# .env
MAILROOM_TRANSPORT=smtp
SMTP_URL=smtps://user:pass@email-smtp.us-east-1.amazonaws.com:465
PUBLIC_URL=https://mail.acme.com
ADMIN_PASSWORD=change-me

docker compose up -d
# → prints your first API key, dashboard at /dashboard`,
};

function DropIn() {
  return (
    <section id="drop-in" className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHead
        kicker="01 / drop-in"
        title={<>Change one URL. <span className="text-foreground/45">Keep everything else.</span></>}
        body="Mailroom matches Resend's endpoints, request bodies, response shapes and error names, so the Resend Node SDK, React Email and your existing webhook handlers keep working. Our test suite drives every endpoint with the real resend npm package."
      />
      <div className="reveal mt-14">
        <Tabs defaultValue="node">
          <TabsList>
            <TabsTrigger value="node">node sdk</TabsTrigger>
            <TabsTrigger value="curl">curl</TabsTrigger>
            <TabsTrigger value="webhooks">webhooks</TabsTrigger>
            <TabsTrigger value="docker">deploy</TabsTrigger>
          </TabsList>
          {Object.entries(SNIPPETS).map(([k, v]) => (
            <TabsContent key={k} value={k}>
              <div className="mt-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0b0b0e] py-5">
                <Code code={v} />
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  );
}

function SectionHead({ kicker, title, body }: { kicker: string; title: React.ReactNode; body: string }) {
  return (
    <div className="max-w-3xl">
      <ScrambleText as="p" trigger="in-view" mode="glyphs" className="font-mono text-xs uppercase tracking-[0.22em] text-signal">
        {kicker}
      </ScrambleText>
      <h2 className="reveal mt-5 text-[clamp(2rem,4.2vw,3.4rem)] font-medium leading-[1.02] tracking-[-0.035em]">{title}</h2>
      <p className="reveal mt-5 max-w-2xl text-[17px] leading-relaxed text-foreground/60" style={{ transitionDelay: "100ms" }}>
        {body}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ pipeline */
const STAGES = [
  { k: "api", t: "POST /emails", d: "Validated, authorised per key and domain, rate-limited, idempotent." },
  { k: "queue", t: "SQLite queue", d: "Durable. Scheduled sends wait here. Crashes re-queue in-flight mail." },
  { k: "sign", t: "DKIM sign", d: "RSA-2048 key per domain, generated and held by you." },
  { k: "send", t: "Transport", d: "SMTP relay, direct-to-MX, or a dev log that sends nothing." },
  { k: "hook", t: "Events", d: "sent · delivered · bounced · opened · clicked → signed webhooks." },
];

function Pipeline() {
  const [ref, seen] = useInView<HTMLDivElement>("-20%");
  const active = useTicker(seen, 900, STAGES.length);
  return (
    <section id="pipeline" className="relative overflow-hidden py-32">
      <RadialGlow colors={["#ff7a2f", "#8f7bff"]} background="#08080a" speed={0.3} className="pointer-events-none absolute inset-0 opacity-25" />
      <div className="relative mx-auto max-w-6xl px-6">
        <SectionHead
          kicker="02 / the life of an email"
          title={<>One process. <span className="text-foreground/45">No Redis, no workers, no vendor.</span></>}
          body="The API, queue, signer, delivery engine, webhook dispatcher and dashboard all run in one Bun process on one SQLite file. Back it up with cp."
        />
        <div ref={ref} className="reveal relative mt-16">
          <div className="absolute left-0 right-0 top-[38px] hidden h-px bg-gradient-to-r from-transparent via-white/15 to-transparent lg:block">
            {seen && (
              <span
                className="packet absolute -top-[3px] size-[7px] rounded-full bg-signal shadow-[0_0_18px_4px_rgba(255,122,47,.7)]"
                style={{ animation: `packet ${STAGES.length * 0.9}s linear infinite` }}
              />
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-5">
            {STAGES.map((s, i) => (
              <div key={s.k} className="relative">
                <div
                  className={`mx-auto mb-5 hidden size-[18px] rounded-full border transition-all duration-500 lg:block ${
                    i === active ? "scale-125 border-signal bg-signal shadow-[0_0_24px_rgba(255,122,47,.8)]" : "border-white/25 bg-background"
                  }`}
                  style={{ marginTop: 29 }}
                />
                <AsciiBox width={22} fluid title={`0${i + 1}`} className="w-full" bg="bg-[#0b0b0e]" padY={1}>
                  <div className="px-[1ch] font-mono text-[12.5px]">
                    <div className={`transition-colors duration-500 ${i === active ? "text-signal" : "text-foreground"}`}>{s.t}</div>
                    <div className="mt-2 leading-relaxed text-ascii-soft">{s.d}</div>
                  </div>
                </AsciiBox>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ features */
const FEATURES = [
  ["Domains + DKIM", "Add a domain, publish three TXT records, click verify. Sending is blocked until DKIM and SPF check out."],
  ["Retries & bounces", "4xx and timeouts back off and retry. 5xx becomes email.bounced. Give-ups become email.failed."],
  ["Signed webhooks", "Nine event types, delivered in order per endpoint, retried for ~17 hours, verifiable with resend.webhooks.verify()."],
  ["Open & click tracking", "Per domain. Click links are HMAC-signed, so your redirect can't be abused as an open redirect."],
  ["Scheduling", "scheduled_at accepts ISO dates or \"in 2 hours\". Reschedule or cancel until it leaves the queue."],
  ["Scoped API keys", "Full or sending-only, optionally locked to one domain. Stored as SHA-256 hashes, shown once."],
  ["Idempotency + limits", "Idempotency-Key replays the first response for 24h. Per-key token buckets with ratelimit-* headers."],
  ["A real dashboard", "Search every email, preview HTML in a sandbox, read the raw signed MIME, watch the event timeline."],
] as const;

function Features() {
  return (
    <section id="features" className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHead
        kicker="03 / batteries"
        title={<>Everything a transactional <br className="hidden md:block" />email API needs.</>}
        body="Not a toy SMTP wrapper. The parts that usually make you pay for a hosted provider are here, tested end to end."
      />
      <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(([t, d], i) => (
          <div key={t} className="reveal group" style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
            <AsciiBox width={28} fluid title={t.toLowerCase()} className="h-full w-full" bg="bg-[#0b0b0e]" padY={1}>
              <p className="px-[1ch] font-mono text-[12.5px] leading-relaxed text-ascii-soft transition-colors group-hover:text-foreground/85">{d}</p>
            </AsciiBox>
          </div>
        ))}
      </div>
      <div className="reveal mt-20 grid grid-cols-2 gap-y-12 border-t border-white/5 pt-14 md:grid-cols-4">
        {[
          [22, "", "end-to-end tests"],
          [9, "", "webhook event types"],
          [3, "", "delivery transports"],
          [0, "", "external services"],
        ].map(([v, s, l]) => (
          <div key={l as string}>
            <DitherNumber value={v as number} suffix={s as string} trigger="in-view" size="display" color="ink" accent="orange" />
            <p className="mt-2 font-mono text-xs uppercase tracking-[0.18em] text-ascii-comment">{l}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- globe */
const CITIES = {
  you: [37.77, -122.42],
  ny: [40.71, -74.0],
  london: [51.5, -0.12],
  berlin: [52.52, 13.4],
  lagos: [6.52, 3.37],
  mumbai: [19.07, 72.88],
  tokyo: [35.68, 139.69],
  sydney: [-33.87, 151.2],
  saopaulo: [-23.55, -46.63],
} as const;

function Globe() {
  const dests = (Object.keys(CITIES) as (keyof typeof CITIES)[]).filter((k) => k !== "you");
  return (
    <section className="relative overflow-hidden py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-2">
        <div>
          <SectionHead
            kicker="04 / direct delivery"
            title={<>Relay through anyone. <span className="text-foreground/45">Or no one.</span></>}
            body="Point SMTP_URL at SES, Postmark, Mailgun or your own Postfix, and you keep their IP reputation with your keys and your logs. Or switch to the mx transport and Mailroom talks to every recipient's mail server itself: MX lookup, priority fallback, opportunistic TLS."
          />
          <div className="reveal mt-8 flex flex-wrap gap-2">
            <Badge variant="outline">MAILROOM_TRANSPORT=smtp</Badge>
            <Badge variant="outline">=mx</Badge>
            <Badge variant="outline">=log</Badge>
          </div>
        </div>
        <div className="reveal relative mx-auto aspect-square w-full max-w-[520px]">
          <DitherGlobe
            color="ink"
            accent="orange"
            speed={0.6}
            tilt={18}
            atmosphere
            draggable
            markers={[{ at: CITIES.you as [number, number], color: "orange" }, ...dests.map((k) => ({ at: CITIES[k] as [number, number] }))]}
            arcs={dests.map((k) => ({ from: CITIES.you as [number, number], to: CITIES[k] as [number, number], color: "orange" }))}
            className="size-full"
          />
          <p className="absolute bottom-2 left-0 right-0 text-center font-mono text-[11px] text-ascii-comment">illustration · drag to spin</p>
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- dashboard */
function Dashboard() {
  const [shot, setShot] = useState<"list" | "detail">("list");
  const [reveal, setReveal] = useState(false);
  const src = `${import.meta.env.BASE_URL}${shot === "list" ? "dashboard-emails.png" : "dashboard-email.png"}`;
  return (
    <section className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHead
        kicker="05 / the dashboard"
        title={<>See every email. <span className="text-foreground/45">Down to the signed bytes.</span></>}
        body="Search by recipient or subject, filter by status, preview the HTML in a sandboxed frame, read the exact DKIM-signed MIME, and follow each event from queued to clicked. Hover to un-dither the real screenshot."
      />
      <div className="reveal mt-10 flex gap-2 font-mono text-xs">
        {(["list", "detail"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setShot(s)}
            className={`rounded-full border px-3 py-1 transition ${shot === s ? "border-signal text-signal" : "border-white/10 text-ascii-comment hover:text-foreground"}`}
          >
            {s === "list" ? "/dashboard/emails" : "/dashboard/emails/:id"}
          </button>
        ))}
      </div>
      <div
        className="reveal relative mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#0b0b0e] shadow-2xl shadow-black"
        onMouseEnter={() => setReveal(true)}
        onMouseLeave={() => setReveal(false)}
      >
        <div className="relative aspect-[1280/800] w-full">
          <div className="absolute inset-0 [&_canvas]:!size-full [&_canvas]:[image-rendering:pixelated]">
          <DitheredImage
            key={src}
            src={src}
            alt="The Mailroom dashboard, dithered"
            width={1280}
            height={800}
            algorithm="Atkinson"
            palette="#08080a,#3a3430,#ff7a2f,#f3f1ec"
            pixelSize={2}
            grayscale={false}
          />
          </div>
          <img
            src={src}
            alt="The Mailroom dashboard"
            className="absolute inset-0 size-full transition-opacity duration-700"
            style={{ opacity: reveal ? 1 : 0 }}
          />
        </div>
        <DitherFade side="bottom" size={110} className="pointer-events-none" />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- compare */
const ROWS = [
  ["Source code", "Closed", "MIT, on GitHub"],
  ["Where your email logs live", "The vendor's cloud", "One SQLite file on your server"],
  ["SDK", "Theirs", "Theirs: the Resend SDK, unchanged"],
  ["DKIM private keys", "Held by the vendor", "Generated and held by you"],
  ["Cost at scale", "Per-email pricing tiers", "Your relay's price, or $0 relay with direct MX"],
  ["Leaving", "A migration project", "Change one env var back"],
];

function Compare() {
  return (
    <section className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHead
        kicker="06 / why self-host"
        title={<>Same developer experience. <span className="text-foreground/45">Different owner.</span></>}
        body="Hosted email APIs are great until you need your data in your region, your keys in your vault, or your bill to stop scaling with your success."
      />
      <div className="reveal mt-14 overflow-x-auto font-mono text-[13px]">
        <Table widths={[30, 28, 52]}>
          <TableHeader>
            <TableRow>
              <TableHead />
              <TableHead>hosted email api</TableHead>
              <TableHead className="text-signal">mailroom</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ROWS.map(([a, b, c]) => (
              <TableRow key={a}>
                <TableCell className="text-ascii-soft">{a}</TableCell>
                <TableCell className="text-foreground/50">{b}</TableCell>
                <TableCell>{c}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- faq */
const FAQ = [
  ["Is Mailroom affiliated with Resend?", "No. It's an independent open-source project that implements the same REST API, so Resend's Node SDK works against it unchanged (it's what our tests use). Other SDKs that let you override the base URL should work too. Resend is a great product; Mailroom is for when you want to run it yourself."],
  ["Will my email land in the inbox?", "Deliverability comes from the sending IP and your DNS. The easiest path is the smtp transport through a reputable relay like SES or Postmark: you keep their reputation and add your own DKIM, logs and webhooks. Direct MX works, but needs port 25, a matching PTR record and IP warm-up."],
  ["Is it production-ready?", "It's v0.1: one node, one SQLite file, 22 end-to-end tests including real DKIM verification. It fits small and medium transactional volumes well. Read the code first; it's about two thousand lines."],
  ["What isn't built yet?", "Receiving inbound email, audiences and broadcasts, templates, multi-user accounts, and pulling bounce data from a relay provider's own webhooks."],
  ["How do I migrate from Resend?", "Deploy Mailroom, add and verify your domain (Mailroom uses its own DKIM selector, so it sits next to your existing records), create an API key, then set RESEND_BASE_URL and swap the key. Your code doesn't change."],
];

function Faq() {
  return (
    <section id="faq" className="relative mx-auto max-w-3xl px-6 py-32">
      <ScrambleText as="p" trigger="in-view" mode="glyphs" className="text-center font-mono text-xs uppercase tracking-[0.22em] text-signal">
        07 / questions
      </ScrambleText>
      <h2 className="reveal mt-5 text-center text-[clamp(2rem,4vw,3rem)] font-medium tracking-[-0.035em]">Straight answers.</h2>
      <div className="reveal mt-12 font-mono text-[13.5px]">
        <Accordion>
          {FAQ.map(([q, a]) => (
            <AccordionItem key={q} value={q}>
              <AccordionTrigger>{q}</AccordionTrigger>
              <AccordionContent>
                <p className="leading-relaxed text-ascii-soft">{a}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- cta */
function Cta() {
  return (
    <section className="relative overflow-hidden border-t border-white/5">
      <Beams className="pointer-events-none absolute inset-0 opacity-25" origin={[0.5, 1.08]} angle={0} spread={56} rays={14} />
      <div className="relative mx-auto flex max-w-4xl flex-col items-center px-6 py-40 text-center">
        <DitherText as="h2" color="ink" direction="up" className="text-[clamp(3rem,9vw,7.5rem)] font-medium leading-[0.9] tracking-[-0.05em]">
          Own your email.
        </DitherText>
        <p className="reveal mt-8 max-w-lg text-lg text-foreground/65">Clone it, run it, point the SDK at it. It takes about a minute, and it costs nothing to try.</p>
        <div className="reveal mt-10 flex flex-col items-center gap-4">
          <CopyCommand cmd={CLONE} short={CLONE} />
          <div className="flex items-center gap-2 font-mono text-xs text-ascii-comment">
            press <Kbd>⌘</Kbd>
            <Kbd>C</Kbd> after clicking · or{" "}
            <a href={REPO} className="text-foreground underline decoration-signal underline-offset-4">
              read the source
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-white/5">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 py-10 font-mono text-xs text-ascii-comment md:flex-row md:items-center">
        <div className="flex items-center gap-2.5 text-foreground">
          <Logo /> mailroom
          <span className="text-ascii-comment">· MIT licensed · not affiliated with Resend</span>
        </div>
        <div className="flex gap-6">
          <a href={REPO} className="hover:text-foreground">GitHub</a>
          <a href={`${REPO}#readme`} className="hover:text-foreground">Docs</a>
          <a href={`${REPO}/blob/main/LICENSE`} className="hover:text-foreground">License</a>
        </div>
      </div>
    </footer>
  );
}

export default function App() {
  useRevealAll();
  return (
    <main className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <Nav />
      <Hero />
      <Marquee />
      <DropIn />
      <Pipeline />
      <Features />
      <Globe />
      <Dashboard />
      <Compare />
      <Faq />
      <Cta />
      <Footer />
    </main>
  );
}
