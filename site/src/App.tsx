import { useEffect, useState, type ReactNode } from "react";
import { DitheredImage } from "@ditherkit/react";
import { GrainGradient } from "@/components/grain-gradient";
import { DitherGlobe } from "@/components/dithercn/dither-globe";
import { ScrambleText } from "@/components/dithercn/scramble-text";
import { DitherNumber } from "@/components/dithercn/dither-number";
import { DitherText } from "@/components/dithercn/dither-text";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ascii-ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ascii-ui/accordion";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ascii-ui/table";
import { Code } from "@/site/code";
import { DitherCanvas, envelopeScene, wavesScene } from "@/site/dither-canvas";
import { REPO, useCopy, useInView, useRevealAll, useTicker } from "@/site/hooks";

const CLONE = "git clone https://github.com/arjunkshah12345-hash/mailroom && cd mailroom && bun install && bun start";

/* --------------------------------------------------------------- frame */
/** The page sits in one column with hairline rails; sections are rows in it. */
function Row({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`relative border-b border-white/10 ${className}`}>
      <Corner className="-left-[5px] -top-[5px]" />
      <Corner className="-right-[5px] -top-[5px]" />
      {children}
    </section>
  );
}
function Corner({ className }: { className: string }) {
  return <span className={`pointer-events-none absolute z-10 size-[9px] ${className}`} style={{ background: "linear-gradient(#fff,#fff) center/1px 100% no-repeat, linear-gradient(#fff,#fff) center/100% 1px no-repeat" }} />;
}
function Label({ children }: { children: string }) {
  return (
    <ScrambleText as="p" trigger="in-view" mode="glyphs" className="font-mono text-[11px] uppercase tracking-[0.24em] text-white/45">
      {children}
    </ScrambleText>
  );
}

/* ----------------------------------------------------------------- nav */
function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#fff" />
      <path d="M7.5 11h17v11h-17z" fill="none" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M7.5 11l8.5 6.6 8.5-6.6" fill="none" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  );
}

function Nav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 10);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`sticky top-0 z-50 border-b transition-colors duration-300 ${scrolled ? "border-white/10 bg-black/80 backdrop-blur-md" : "border-transparent bg-black"}`}>
      <nav className="mx-auto flex h-14 max-w-[1200px] items-center justify-between border-x border-white/10 px-6">
        <a href="#top" className="flex items-center gap-2.5 text-[15px] font-medium tracking-tight">
          <Logo /> mailroom
        </a>
        <div className="hidden items-center gap-7 text-[13px] text-white/55 md:flex">
          {[["Drop-in", "#drop-in"], ["How it works", "#pipeline"], ["Features", "#features"], ["FAQ", "#faq"]].map(([l, h]) => (
            <a key={h} href={h} className="transition-colors hover:text-white">{l}</a>
          ))}
        </div>
        <a href={REPO} className="flex h-8 items-center gap-2 rounded-md bg-white px-3 text-[13px] font-medium text-black transition-opacity hover:opacity-85">
          <GitHubIcon /> GitHub
        </a>
      </nav>
    </header>
  );
}
function GitHubIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/* ---------------------------------------------------------------- hero */
function CopyCommand({ cmd, short }: { cmd: string; short: string }) {
  const { copied, copy } = useCopy();
  return (
    <button
      onClick={() => copy(cmd)}
      className="group flex h-11 max-w-full items-center gap-3 rounded-md border border-white/15 px-4 font-mono text-[13px] text-white/80 transition-colors hover:border-white/40 hover:text-white"
      title="Copy to clipboard"
    >
      <span className="text-white/40">$</span>
      <span className="truncate">{short}</span>
      <span className="ml-1 shrink-0 text-[11px] uppercase tracking-wider text-white/35 group-hover:text-white/70">{copied === cmd ? "copied" : "copy"}</span>
    </button>
  );
}

function Hero() {
  return (
    <Row id="top" className="overflow-hidden">
      <div className="grid min-h-[calc(100svh-56px)] items-center lg:grid-cols-[1.05fr_1fr]">
        <div className="relative z-10 px-6 py-20 md:px-12">
          <div className="reveal">
            <Label>Open source · MIT · Resend-compatible</Label>
          </div>
          <h1 className="reveal mt-7 text-[clamp(3rem,6.6vw,5.9rem)] font-medium leading-[0.93] tracking-[-0.05em]" style={{ transitionDelay: "80ms" }}>
            Email infra
            <br />
            you own.
          </h1>
          <p className="reveal mt-8 max-w-[30rem] text-[17px] leading-relaxed text-white/55" style={{ transitionDelay: "160ms" }}>
            Mailroom is an open-source email API that speaks Resend's API. Keep your SDK, point it at your own server, and get DKIM, retries, signed webhooks
            and a dashboard from one Bun process.
          </p>
          <div className="reveal mt-10 flex flex-wrap items-center gap-3" style={{ transitionDelay: "240ms" }}>
            <a href={REPO} className="flex h-11 items-center gap-2 rounded-md bg-white px-5 text-[14px] font-medium text-black transition-opacity hover:opacity-85">
              Self-host it <span aria-hidden>→</span>
            </a>
            <CopyCommand cmd={CLONE} short="git clone …/mailroom" />
          </div>
        </div>
        <div className="reveal relative flex items-center justify-center border-white/10 lg:h-full lg:border-l" style={{ transitionDelay: "120ms" }}>
          <div className="absolute inset-0 [background-image:linear-gradient(rgba(255,255,255,.06)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.06)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(circle_at_center,black,transparent_70%)]" />
          <DitherCanvas draw={envelopeScene} width={560} height={560} pixel={2} className="relative" />
          <span className="absolute bottom-5 left-6 font-mono text-[10px] uppercase tracking-[0.24em] text-white/30">fig. 01 · 1-bit, ordered dither</span>
        </div>
      </div>
    </Row>
  );
}

function Stats() {
  const items: [number, string][] = [
    [1, "env var to switch"],
    [22, "end-to-end tests"],
    [9, "signed webhook events"],
    [0, "external services"],
  ];
  return (
    <Row>
      <div className="grid grid-cols-2 md:grid-cols-4">
        {items.map(([v, l], i) => (
          <div key={l} className={`px-6 py-10 md:px-10 ${i ? "border-l border-white/10" : ""} ${i === 2 ? "max-md:border-l-0 max-md:border-t" : ""} ${i === 3 ? "max-md:border-t" : ""}`}>
            <DitherNumber value={v} trigger="in-view" size="xl" color="ink" accent="none" />
            <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.18em] text-white/45">{l}</p>
          </div>
        ))}
      </div>
    </Row>
  );
}

/* ------------------------------------------------------------- drop-in */
const SNIPPETS: Record<string, string> = {
  node: `import { Resend } from "resend";

// RESEND_BASE_URL=https://mail.acme.com  ← the only change
const resend = new Resend(process.env.MAILROOM_KEY);

await resend.emails.send({
  from: "Acme <hello@acme.com>",
  to: ["jane@example.com"],
  subject: "Your receipt #1042",
  react: <Receipt order={order} />,
  scheduledAt: "in 10 min",
}, { idempotencyKey: \`receipt-\${order.id}\` });`,
  curl: `curl -X POST https://mail.acme.com/emails \\
  -H "Authorization: Bearer $MAILROOM_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "Acme <hello@acme.com>",
    "to": "jane@example.com",
    "subject": "Your receipt #1042",
    "html": "<p>Thanks for your order</p>"
  }'`,
  webhooks: `// Standard Webhooks signatures, the scheme Resend uses
const event = resend.webhooks.verify({
  payload: await req.text(),
  headers: {
    id: req.headers.get("svix-id"),
    timestamp: req.headers.get("svix-timestamp"),
    signature: req.headers.get("svix-signature"),
  },
  webhookSecret: process.env.MAILROOM_WEBHOOK_SECRET,
});
if (event.type === "email.bounced") await suppress(event.data.to);`,
  deploy: `# .env
MAILROOM_TRANSPORT=smtp
SMTP_URL=smtps://user:pass@email-smtp.us-east-1.amazonaws.com:465
PUBLIC_URL=https://mail.acme.com
ADMIN_PASSWORD=change-me

docker compose up -d   # prints your first API key`,
};

function SplitHead({ label, title, body }: { label: string; title: ReactNode; body: string }) {
  return (
    <div className="px-6 py-16 md:px-12 md:py-20">
      <Label>{label}</Label>
      <h2 className="reveal mt-6 max-w-[18ch] text-[clamp(2rem,3.3vw,3rem)] font-medium leading-[1.02] tracking-[-0.045em]">{title}</h2>
      <p className="reveal mt-6 max-w-[28rem] text-[16px] leading-relaxed text-white/55" style={{ transitionDelay: "80ms" }}>
        {body}
      </p>
    </div>
  );
}

function DropIn() {
  return (
    <Row id="drop-in">
      <div className="grid lg:grid-cols-[1fr_1.1fr]">
        <SplitHead
          label="01 · Drop-in"
          title="Change one URL. Keep everything else."
          body="Same endpoints, bodies, responses and error names as Resend, so the Resend Node SDK, React Email and your webhook handlers keep working. Our test suite drives every endpoint with the real resend npm package."
        />
        <div className="reveal border-white/10 px-6 pb-12 md:px-12 lg:border-l lg:py-20">
          <Tabs defaultValue="node">
            <TabsList>
              <TabsTrigger value="node">node</TabsTrigger>
              <TabsTrigger value="curl">curl</TabsTrigger>
              <TabsTrigger value="webhooks">webhooks</TabsTrigger>
              <TabsTrigger value="deploy">deploy</TabsTrigger>
            </TabsList>
            {Object.entries(SNIPPETS).map(([k, v]) => (
              <TabsContent key={k} value={k}>
                <div className="mt-5 rounded-lg border border-white/10 bg-white/[0.02] py-5">
                  <Code code={v} />
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </div>
    </Row>
  );
}

/* ------------------------------------------------------------ pipeline */
const STAGES = [
  ["POST /emails", "Validated, authorised per key and domain, rate-limited, idempotent."],
  ["SQLite queue", "Durable. Scheduled sends wait here; a crash re-queues in-flight mail."],
  ["DKIM sign", "An RSA-2048 key per domain, generated and held by you."],
  ["Transport", "SMTP relay, direct-to-MX, or a dev log that sends nothing."],
  ["Webhooks", "sent · delivered · bounced · opened · clicked, signed and retried."],
];

function Pipeline() {
  const [ref, seen] = useInView<HTMLDivElement>("-15%");
  const active = useTicker(seen, 1100, STAGES.length);
  return (
    <Row id="pipeline" className="overflow-hidden">
      <GrainGradient
        colors={["#000000", "#2a2a2a", "#000000"]}
        background="#000000"
        speed={0.25}
        grain={0.6}
        dither={{ enabled: true, cell: 2, levels: 2 }}
        className="pointer-events-none absolute inset-0 opacity-60"
      />
      <div className="relative">
        <SplitHead
          label="02 · How it works"
          title="One process. No Redis. No vendor."
          body="The API, queue, signer, delivery engine, webhook dispatcher and dashboard all run in one Bun process on one SQLite file. Back it up with cp."
        />
        <div ref={ref} className="reveal grid border-t border-white/10 md:grid-cols-5">
          {STAGES.map(([t, d], i) => (
            <div
              key={t}
              className={`min-h-[220px] px-6 py-7 transition-colors duration-500 ${i ? "md:border-l" : ""} border-white/10 max-md:border-t ${
                i === active ? "bg-white text-black" : "bg-black/60 text-white"
              }`}
            >
              <div className={`font-mono text-[11px] tracking-[0.2em] ${i === active ? "text-black/50" : "text-white/35"}`}>0{i + 1}</div>
              <div className="mt-10 text-[17px] font-medium tracking-tight">{t}</div>
              <p className={`mt-3 text-[13.5px] leading-relaxed ${i === active ? "text-black/65" : "text-white/50"}`}>{d}</p>
            </div>
          ))}
        </div>
      </div>
    </Row>
  );
}

/* ------------------------------------------------------------ features */
const FEATURES = [
  ["Domains + DKIM", "Add a domain, publish three TXT records, verify. Sending stays blocked until DKIM and SPF check out."],
  ["Retries & bounces", "4xx and timeouts back off and retry. 5xx becomes email.bounced; give-ups become email.failed."],
  ["Signed webhooks", "Nine events, in order per endpoint, retried for ~17 hours. Verifiable with resend.webhooks.verify()."],
  ["Open & click tracking", "Per domain. Click links are HMAC-signed, so the redirect can't be abused."],
  ["Scheduling", "scheduled_at takes ISO dates or \"in 2 hours\". Reschedule or cancel until it leaves the queue."],
  ["Scoped API keys", "Full or sending-only, optionally locked to one domain. Stored as SHA-256 hashes."],
  ["Idempotency + limits", "Idempotency-Key replays the first response for 24h. Per-key rate limits with ratelimit-* headers."],
  ["A real dashboard", "Search every email, preview HTML in a sandbox, read the signed MIME, follow the event timeline."],
] as const;

function Features() {
  return (
    <Row id="features">
      <SplitHead label="03 · Batteries" title="Everything a transactional API needs." body="The parts you'd usually pay a hosted provider for are here, and they're tested end to end." />
      <div className="grid border-t border-white/10 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(([t, d], i) => (
          <div
            key={t}
            className={`reveal group relative border-white/10 px-6 py-8 transition-colors hover:bg-white/[0.03] ${i % 4 ? "lg:border-l" : ""} ${i % 2 ? "sm:max-lg:border-l" : ""} ${i >= 4 ? "lg:border-t" : ""} ${i >= 2 ? "sm:max-lg:border-t" : ""} ${i ? "max-sm:border-t" : ""}`}
            style={{ transitionDelay: `${(i % 4) * 60}ms` }}
          >
            <div className="font-mono text-[11px] text-white/30">{String(i + 1).padStart(2, "0")}</div>
            <div className="mt-6 text-[16px] font-medium tracking-tight">{t}</div>
            <p className="mt-2.5 text-[13.5px] leading-relaxed text-white/50">{d}</p>
          </div>
        ))}
      </div>
    </Row>
  );
}

/* --------------------------------------------------------------- globe */
const CITIES: [number, number][] = [
  [50.1, 8.7], [40.7, -74.0], [51.5, -0.1], [64.1, -21.9], [55.8, 37.6], [25.2, 55.3], [19.1, 72.9], [6.5, 3.4], [-33.9, 18.4], [-23.5, -46.6], [37.8, -122.4], [35.7, 139.7],
];
function Globe() {
  return (
    <Row className="overflow-hidden">
      <div className="grid items-center lg:grid-cols-2">
        <SplitHead
          label="04 · Delivery"
          title="Relay through anyone. Or no one."
          body="Point SMTP_URL at SES, Postmark, Mailgun or Postfix and keep their IP reputation with your keys and logs. Or use the mx transport and Mailroom talks to every recipient's mail server itself, with MX lookup, priority fallback and opportunistic TLS."
        />
        <div className="reveal relative mx-auto aspect-square w-full max-w-[560px] border-white/10 p-6 lg:border-l">
          <DitherGlobe
            color="ink"
            accent="ink"
            speed={0.5}
            tilt={20}
            atmosphere
            draggable
            markers={CITIES.map((at, i) => ({ at, color: i ? "grey" : "ink" }))}
            arcs={CITIES.slice(1).map((to) => ({ from: CITIES[0]!, to, color: "ink" }))}
            className="size-full"
          />
          <span className="absolute bottom-5 left-6 font-mono text-[10px] uppercase tracking-[0.24em] text-white/30">fig. 02 · drag to spin</span>
        </div>
      </div>
    </Row>
  );
}

/* ----------------------------------------------------------- dashboard */
function Dashboard() {
  const [shot, setShot] = useState<"list" | "detail">("list");
  const [reveal, setReveal] = useState(false);
  const src = `${import.meta.env.BASE_URL}${shot === "list" ? "dashboard-emails.png" : "dashboard-email.png"}`;
  return (
    <Row>
      <div className="flex flex-wrap items-end justify-between gap-6 pr-6 md:pr-12">
        <SplitHead label="05 · Dashboard" title="See every email. Down to the signed bytes." body="Search, filter, preview the HTML in a sandbox, read the exact DKIM-signed MIME, and follow each event from queued to clicked. Hover to see the real screenshot." />
        <div className="mb-16 flex gap-2 font-mono text-[11px] md:mb-20">
          {(["list", "detail"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setShot(s)}
              className={`h-8 rounded-md border px-3 uppercase tracking-wider transition-colors ${shot === s ? "border-white bg-white text-black" : "border-white/15 text-white/50 hover:text-white"}`}
            >
              {s === "list" ? "inbox" : "email"}
            </button>
          ))}
        </div>
      </div>
      <div className="border-t border-white/10 p-3 md:p-6">
        <div className="reveal relative aspect-[1280/800] w-full overflow-hidden rounded-lg border border-white/10 bg-black" onMouseEnter={() => setReveal(true)} onMouseLeave={() => setReveal(false)}>
          <div className="absolute inset-0 [&_canvas]:!size-full [&_canvas]:[image-rendering:pixelated]">
            <DitheredImage key={src} src={src} alt="The Mailroom dashboard, 1-bit dithered" width={1280} height={800} algorithm="Atkinson" palette="#000000,#ffffff" pixelSize={1} brightness={38} contrast={45} />
          </div>
          <img src={src} alt="The Mailroom dashboard" className="absolute inset-0 size-full grayscale transition-opacity duration-500" style={{ opacity: reveal ? 1 : 0 }} />
          <span className="absolute bottom-3 left-4 font-mono text-[10px] uppercase tracking-[0.24em] text-white/40">fig. 03 · real screenshot, atkinson dither</span>
        </div>
      </div>
    </Row>
  );
}

/* ------------------------------------------------------------- compare */
const ROWS = [
  ["Source code", "Closed", "MIT, on GitHub"],
  ["Email logs", "Vendor's cloud", "SQLite file on your server"],
  ["SDK", "Resend SDK", "Resend SDK, unchanged"],
  ["DKIM keys", "Held by vendor", "Generated and held by you"],
  ["Cost at scale", "Per-email tiers", "Relay price, or $0 direct MX"],
  ["Leaving", "A migration", "Change one env var back"],
];
function Compare() {
  return (
    <Row>
      <div className="grid lg:grid-cols-[1fr_1.1fr]">
        <SplitHead label="06 · Why self-host" title="Same developer experience. Different owner." body="Hosted email APIs are great until you need your data in your region, your keys in your vault, or your bill to stop scaling with you." />
        <div className="reveal overflow-x-auto border-white/10 px-6 pb-12 font-mono text-[12px] md:px-12 lg:border-l lg:py-20">
          <Table widths={[16, 18, 29]}>
            <TableHeader>
              <TableRow>
                <TableHead />
                <TableHead>hosted api</TableHead>
                <TableHead>mailroom</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ROWS.map(([a, b, c]) => (
                <TableRow key={a}>
                  <TableCell className="text-white/50">{a}</TableCell>
                  <TableCell className="text-white/35">{b}</TableCell>
                  <TableCell>{c}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </Row>
  );
}

/* ----------------------------------------------------------------- faq */
const FAQ = [
  ["Is Mailroom affiliated with Resend?", "No. It's an independent open-source project that implements the same REST API, so Resend's Node SDK works against it unchanged (it's what our tests use). Other SDKs that let you override the base URL should work too."],
  ["Will my email land in the inbox?", "Deliverability comes from the sending IP and your DNS. The easiest path is the smtp transport through a reputable relay like SES or Postmark: you keep their reputation and add your own DKIM, logs and webhooks. Direct MX needs port 25, a matching PTR record and IP warm-up."],
  ["Is it production-ready?", "It's v0.1: one node, one SQLite file, 22 end-to-end tests including real DKIM verification. It fits small and medium transactional volumes. Read the code first; it's about two thousand lines."],
  ["What isn't built yet?", "Receiving inbound email, audiences and broadcasts, templates, multi-user accounts, and pulling bounce data from a relay provider's own webhooks."],
  ["How do I migrate from Resend?", "Deploy Mailroom, add and verify your domain (it uses its own DKIM selector, so it sits next to your existing records), create an API key, then set RESEND_BASE_URL and swap the key."],
];
function Faq() {
  return (
    <Row id="faq">
      <div className="grid lg:grid-cols-[1fr_1.1fr]">
        <SplitHead label="07 · Questions" title="Straight answers." body="If something here is wrong or missing, open an issue on GitHub." />
        <div className="reveal border-white/10 px-6 pb-12 font-mono text-[13px] md:px-12 lg:border-l lg:py-20">
          <Accordion>
            {FAQ.map(([q, a]) => (
              <AccordionItem key={q} value={q}>
                <AccordionTrigger>{q}</AccordionTrigger>
                <AccordionContent>
                  <p className="font-sans text-[14.5px] leading-relaxed text-white/55">{a}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </Row>
  );
}

/* ----------------------------------------------------------------- cta */
function Cta() {
  return (
    <Row className="overflow-hidden">
      <div className="pointer-events-none absolute inset-0 flex items-end justify-center opacity-90">
        <DitherCanvas draw={wavesScene} width={1200} height={560} pixel={3} />
      </div>
      <div className="relative flex flex-col items-center px-6 py-36 text-center">
        <Label>Self-host in a minute</Label>
        <DitherText as="h2" color="ink" direction="up" className="mt-8 text-[clamp(3.2rem,10vw,8.5rem)] font-medium leading-[0.88] tracking-[-0.055em]">
          Own your email.
        </DitherText>
        <div className="reveal mt-12 flex flex-col items-center gap-4 rounded-lg bg-black/85 p-2">
          <CopyCommand cmd={CLONE} short={CLONE} />
          <a href={REPO} className="font-mono text-[12px] uppercase tracking-[0.2em] text-white/50 underline decoration-white/30 underline-offset-[6px] hover:text-white">
            read the source
          </a>
        </div>
      </div>
    </Row>
  );
}

function Footer() {
  return (
    <footer className="flex flex-col items-start justify-between gap-4 px-6 py-8 font-mono text-[11px] text-white/40 md:flex-row md:items-center md:px-12">
      <div className="flex items-center gap-2.5 text-white">
        <Logo size={18} /> <span className="font-sans text-[13px]">mailroom</span>
        <span className="text-white/35">· MIT · not affiliated with Resend</span>
      </div>
      <div className="flex gap-6 uppercase tracking-[0.18em]">
        <a href={REPO} className="hover:text-white">GitHub</a>
        <a href={`${REPO}#readme`} className="hover:text-white">Docs</a>
        <a href={`${REPO}/blob/main/LICENSE`} className="hover:text-white">License</a>
      </div>
    </footer>
  );
}

export default function App() {
  useRevealAll();
  return (
    <div className="min-h-screen bg-black text-white">
      <Nav />
      <main className="mx-auto max-w-[1200px] border-x border-white/10">
        <Hero />
        <Stats />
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
    </div>
  );
}
