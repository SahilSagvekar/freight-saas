import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  FileText,
  Inbox,
  MapPin,
  Package,
  Plus,
  Receipt,
  ShieldCheck,
  Tag,
  Users,
  type LucideIcon,
} from "lucide-react";
import { DEFAULT_FOUNDING_CAP as FOUNDING_N, PRICING, FREIGHT_PLAN, TRIAL_DAYS } from "@/lib/plans";
import { APP_NAME } from "@/lib/utils";
import { body } from "./_landing/fonts";
import { FoundingCounter } from "./_landing/founding-counter";
import { FreightDemo } from "./_landing/freight-demo";
import { MiniBol, MiniInvoice, MiniLabel, MiniPackingList } from "./_landing/mini-docs";
import { Reveal } from "./_landing/reveal";

export const metadata: Metadata = {
  title: { absolute: "Harborline · freight forwarding software for small teams" },
  description: "Take a freight job from website inquiry to quote, shipment, Bill of Lading, cargo labels, tracking and invoice. Type it once.",
};

/* ------------------------------------------------------------------ content */

const SOLUTIONS: { icon: LucideIcon; title: string; text: string; href: string }[] = [
  { icon: Inbox, title: "Website inquiries", text: "A quote-request form for your own website. Requests land in one inbox with route, cargo and weight already filled in.", href: "#how" },
  { icon: Tag, title: "Quotes", text: "Build a priced quote from the inquiry in minutes: charges, tax, currency and a valid-until date.", href: "#how" },
  { icon: Package, title: "Shipments", text: "The accepted quote becomes the job. Parties, packages, container, carrier and status history in one record.", href: "#how" },
  { icon: FileText, title: "Documents and labels", text: "Bill of Lading, HAWB or road note, packing list, commercial invoice and QR cargo labels, filled in for you.", href: "#documents" },
  { icon: MapPin, title: "Customer tracking", text: "Customers follow a link or scan the label to see where their cargo is, so they stop calling you.", href: "#how" },
  { icon: Receipt, title: "Invoices", text: "Invoice straight from the shipment, with due dates, overdue flags and paid status at a glance.", href: "#how" },
];

const REASONS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: FileText, title: "One record. Zero retyping.", text: "Enter the shipper, consignee and packages once. Every document and every status update reads from the same job." },
  { icon: Clock, title: "Live in an afternoon.", text: "Sign up, add your company details and terms, and send your first quote the same day. No implementation project." },
  { icon: ShieldCheck, title: "Your data, kept apart.", text: "Each company is separated inside the database itself, not just in the app. Export everything to CSV whenever you like." },
  { icon: Users, title: "One price for the team.", text: `$${PRICING.standardUsd}/month for up to ${FREIGHT_PLAN.maxUsers} people. No per-user fees, no setup fee, no modules to unlock.` },
];

const FLOW = [
  { title: "Inquiry", text: "Arrives from the form on your website." },
  { title: "Quote", text: "Priced from the inquiry, sent to the customer." },
  { title: "Shipment", text: "The accepted quote becomes the job." },
  { title: "Tracking", text: "Picked up, in transit, arrived, delivered." },
  { title: "Invoice", text: "Made from the shipment, then marked paid." },
];

const DOCS = [
  { name: "Bill of Lading", note: "Becomes a House Air Waybill by air and a road consignment note by road.", Doc: MiniBol, tone: "bg-aqua-100" },
  { name: "Packing list", note: "Pieces, sizes, gross weight and cubic metres, totalled for you.", Doc: MiniPackingList, tone: "bg-lilac-100" },
  { name: "Commercial invoice", note: "HS codes and declared values, ready for your customs broker.", Doc: MiniInvoice, tone: "bg-mint-100" },
  { name: "Cargo labels", note: "100 × 150 mm, one per piece, numbered and QR-coded.", Doc: MiniLabel, tone: "bg-aqua-100" },
];

const FAQ = [
  { q: "Can we use our own wording on the Bill of Lading?", a: "Yes. Your company details and legal terms are set once in Settings and printed on every document." },
  { q: "Does it file customs declarations?", a: "No. It produces the commercial invoice and packing list with HS codes and values, which you then use with your customs broker or system." },
  { q: "Is our data kept separate from other companies?", a: "Yes. Separation is enforced inside the database itself, not just in the app, so one company can never see another's shipments." },
  { q: "Can we bring in our existing jobs, and get our data out?", a: "Yes. Import shipments from a spreadsheet, and export shipments and inquiries to CSV whenever you like." },
  { q: "Does it work with our currency and time zone?", a: "Yes. Each company sets its own currency and time zone when it signs up." },
  { q: "What does it cost, and what happens after the trial?", a: `You get ${TRIAL_DAYS} days free with no card. After that it is $${PRICING.standardUsd}/month for your whole team (up to ${FREIGHT_PLAN.maxUsers} people). Founding customers pay $${PRICING.introUsd}/month for their first ${PRICING.introCycles * 30} days, then $${PRICING.standardUsd}/month, and that price stays. If you don't subscribe, your account becomes read-only and your data stays safe and exportable.` },
  { q: "Can we cancel, and is there a refund?", a: "Cancel any time from the billing page. Every payment has our 30-day money-back guarantee: if Harborline isn't working for you, email us within 30 days of paying and we'll refund that payment." },
];

/* ------------------------------------------------------------------- styles */

const wrap = "mx-auto max-w-6xl px-6";
const pill = "inline-flex h-10 whitespace-nowrap items-center justify-center gap-2 rounded-full px-5 text-[14px] font-medium transition-colors motion-reduce:transition-none";
const btnPrimary = `${pill} land-shine bg-iris-600 text-white hover:bg-iris-700`;
const btnLight = `${pill} bg-white text-deep ring-1 ring-line hover:ring-iris-300`;
const btnAqua = `${pill} land-shine bg-aqua-300 text-deep hover:bg-aqua-200`;
/** Stagger delay for an animated element, read by the --d CSS variable in globals.css. */
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;
const heading = "text-[clamp(2rem,4.2vw,3.25rem)] font-normal leading-[1.12] tracking-[-0.02em] text-deep text-balance";

/* ------------------------------------------------------------ small pieces */

/** The small monospace label that sits above each section title. */
function Chip({ children, tone = "light" }: { children: ReactNode; tone?: "light" | "dark" }) {
  return (
    <span className={`inline-block w-fit rounded-full px-3 py-1 text-[12px] font-medium leading-none ${tone === "dark" ? "bg-white/10 text-aqua-200" : "bg-iris-50 text-iris-700 ring-1 ring-iris-100"}`}>
      {children}
    </span>
  );
}

/** Headline with its second line in the brand blue. */
function Title({ first, accent, as: Tag = "h2", className = "" }: { first: ReactNode; accent: ReactNode; as?: "h1" | "h2"; className?: string }) {
  return (
    <Tag className={`${heading} ${className}`}>
      {first} <span className="block text-iris-600">{accent}</span>
    </Tag>
  );
}

/** A soft blue and mint glow behind a block. Purely decorative. */
function Glow({ className, slow = false }: { className: string; slow?: boolean }) {
  return <div aria-hidden className={`pointer-events-none absolute rounded-full blur-3xl ${slow ? "land-drift-slow" : "land-drift"} ${className}`} />;
}

/** Section wrapper. Keeps the spacing of each block; the `side` prop only nudges padding so layouts stay aligned. */
function Rail({ children, className = "" }: { side: "left" | "right"; children: ReactNode; className?: string }) {
  return <div data-reveal className={`relative ${className}`}>{children}</div>;
}

/** Our own banner graphic: a stack of shipping containers drawn as blocks. */
function ContainerStack({ className = "" }: { className?: string }) {
  const rows = [
    [0, 1, 1, 0],
    [1, 1, 1, 1],
    [1, 0, 1, 1],
    [1, 1, 1, 1],
  ];
  return (
    <svg viewBox="0 0 200 160" className={className} aria-hidden>
      {rows.map((row, y) =>
        row.map((on, x) =>
          on ? (
            <g key={`${x}-${y}`} className="land-bob" style={d((x * 2 + y) * 350)}>
              <rect x={x * 50 + 2} y={y * 40 + 2} width="46" height="36" rx="3" className="fill-aqua-300" opacity={0.55 + ((x + y) % 3) * 0.2} />
              {[10, 20, 30].map((dx) => (
                <rect key={dx} x={x * 50 + 2 + dx} y={y * 40 + 8} width="2" height="24" className="fill-deep" opacity="0.18" />
              ))}
            </g>
          ) : null,
        ),
      )}
    </svg>
  );
}

/** A shipping carton with its label: the mark. */
function Mark({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M3 7.5 12 12l9-4.5M12 12v9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <rect x="14.5" y="13" width="4" height="3" rx="0.5" className="fill-aqua-300" transform="rotate(-27 16.5 14.5)" />
    </svg>
  );
}

function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className={`flex items-center gap-2 text-lg font-medium tracking-tight ${light ? "text-white" : "text-deep"}`}>
      <span className={`flex size-8 items-center justify-center rounded-lg ${light ? "bg-white/15" : "bg-iris-600 text-white"}`}><Mark /></span>
      {APP_NAME}
    </Link>
  );
}

/* --------------------------------------------------------------------- page */

// Signed-in visitors are redirected by src/proxy.ts, so this page reads no cookies and is prerendered at build time.
export default function Home() {
  const contact = process.env.CONTACT_EMAIL ?? "support@example.com";
  const talk = `mailto:${contact}?subject=Harborline`;

  return (
    <div className={`${body.className} overflow-x-clip bg-white text-deep`}>
      <Reveal />
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur">
        <div className={`${wrap} flex h-16 items-center justify-between gap-6`}>
          <Logo />
          <nav className="hidden items-center gap-7 text-[14px] text-[#3b4556] md:flex">
            <a href="#solutions" className="hover:text-iris-600">Solutions</a>
            <a href="#how" className="hover:text-iris-600">How it works</a>
            <a href="#documents" className="hover:text-iris-600">Documents</a>
            <a href="#pricing" className="hover:text-iris-600">Pricing</a>
            <a href="#faq" className="hover:text-iris-600">FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className={`${btnLight} h-9 px-4 text-[12px]`}>Sign in</Link>
            <Link href="/signup" className={`${btnPrimary} hidden h-9 px-4 text-[12px] sm:inline-flex`}>Free trial</Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative">
        <Glow className="left-1/2 top-10 h-72 w-[42rem] -translate-x-1/2 bg-iris-100/70" />
        <Glow className="left-[60%] top-40 h-56 w-80 bg-mint-100/80" />
        <div className={`${wrap} relative pt-16 text-center lg:pt-24`}>
          <div className="land-in mb-6 flex justify-center" style={d(0)}><Chip><span className="land-dot mr-2 inline-block size-1.5 rounded-full bg-iris-600 align-middle" aria-hidden />Freight forwarding software · air, ocean, road</Chip></div>
          <div className="land-in" style={d(100)}><Title as="h1" first="Type the freight job once." accent="Every document follows." className="mx-auto max-w-4xl text-[clamp(2.5rem,5.6vw,4.25rem)]" /></div>
          <p className="land-in mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-muted" style={d(220)}>
            From the inquiry on your website to the quote, Bill of Lading, cargo labels, tracking link and paid invoice, in one simple system built for small forwarding teams.
          </p>
          <div className="land-in mt-8 flex flex-wrap justify-center gap-3" style={d(340)}>
            <Link href="/signup" className={`${btnPrimary} group`}>Start {TRIAL_DAYS}-day free trial<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden /></Link>
            <a href="#how" className={btnLight}>See how it works</a>
          </div>
          <p className="land-in mt-4 font-mono text-[12px] text-subtle" style={d(440)}>No card needed · <FoundingCounter /></p>
        </div>

        <div className={`${wrap} land-in relative mt-14`} style={d(520)}>
          <div className="relative overflow-hidden rounded-2xl bg-iris-600 p-4 sm:p-10">
            <div aria-hidden className="land-grid absolute inset-0 opacity-25 [background-image:linear-gradient(to_right,rgb(255_255_255/0.25)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.25)_1px,transparent_1px)] [background-size:48px_48px]" />
            <div aria-hidden className="land-drift absolute -right-24 -top-24 size-80 rounded-full bg-aqua-300/30 blur-3xl" />
            <div aria-hidden className="land-drift-slow absolute -bottom-28 -left-20 size-72 rounded-full bg-white/10 blur-3xl" />
            <div className="relative mx-auto grid max-w-5xl items-center gap-10 lg:grid-cols-[1fr_30rem]">
              <div className="hidden text-white lg:block">
                <Chip tone="dark">Interactive demo</Chip>
                <p className="mt-4 text-3xl font-light leading-tight tracking-tight">Click through a real job, from inquiry to labels.</p>
                <p className="mt-4 text-iris-100">Pick air, ocean or road and step through it. This is the actual product, with sample data.</p>
              </div>
              <div className="rounded-xl bg-white shadow-[0_30px_80px_-30px_rgb(12_31_61/0.6)] transition-transform duration-500 hover:-translate-y-1 motion-reduce:transition-none">
                <FreightDemo />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Modes */}
      <section className={`${wrap} mt-24`}>
        <Rail side="right" className="pt-6">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <div>
              <Chip>Every mode</Chip>
              <Title first="Air, ocean and road." accent="One way of working." className="mt-4" />
              <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-muted">
                The same shipment record adapts to the mode: house and master B/L for ocean, HAWB and chargeable weight for air, a consignment note for road. Your team learns one screen, not three systems.
              </p>
            </div>
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-aqua-200 via-aqua-100 to-iris-100 p-8">
              <div aria-hidden className="absolute -left-10 top-6 h-24 w-72 rounded-full bg-white/70 blur-2xl" />
              <div aria-hidden className="absolute bottom-0 right-0 h-28 w-80 rounded-full bg-white/60 blur-2xl" />
              <div className="relative">
                <Chip>Modes</Chip>
                <p className="mt-4 text-2xl font-normal leading-snug tracking-tight">Built for small teams.<br /><span className="text-iris-600">Ready for every lane.</span></p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {[["Air", "HAWB · MAWB · 167 kg/m³"], ["Ocean", "HBL · MBL · container and seal"], ["Road", "Consignment note · door to door"]].map(([m, detail], i) => (
                    <div key={m} data-reveal style={d(200 + i * 120)} className="land-bob rounded-xl bg-white/80 px-4 py-3 shadow-card backdrop-blur">
                      <p className="font-mono text-[12px] text-iris-700">{m}</p>
                      <p className="mt-0.5 text-sm text-muted">{detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </Rail>
      </section>

      {/* Solutions */}
      <section id="solutions" className={`${wrap} relative mt-24 scroll-mt-20`}>
        <Glow className="left-1/4 top-24 h-80 w-96 bg-iris-100/60" />
        <Glow className="right-10 top-60 h-72 w-80 bg-mint-100/70" />
        <Rail side="left" className="relative pt-6">
          <div className="text-center">
            <Chip>Solutions</Chip>
            <Title first="Everything a forwarding job needs." accent="Nothing it doesn't." className="mx-auto mt-4 max-w-3xl" />
            <p className="mx-auto mt-4 max-w-xl text-muted">Six parts that work as one, so the details you enter at the start carry all the way to the invoice.</p>
          </div>
          <div className="mt-12 grid gap-3 sm:grid-cols-2">
            {SOLUTIONS.map(({ icon: Icon, title, text, href }, i) => (
              <a key={title} href={href} data-reveal style={d((i % 2) * 90 + Math.floor(i / 2) * 60)} className="group flex min-h-48 flex-col rounded-2xl bg-gradient-to-br from-white to-iris-50/70 p-6 ring-1 ring-iris-100/70 transition-[box-shadow,translate] duration-300 hover:-translate-y-1 hover:shadow-pop hover:ring-iris-200 motion-reduce:transition-none">
                <div className="flex items-start justify-between gap-4">
                  <h3 className="text-lg font-normal text-deep">{title}</h3>
                  <ArrowRight className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-1 group-hover:text-iris-600 motion-reduce:transition-none" aria-hidden />
                </div>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{text}</p>
                <Icon className="mt-auto size-5 text-iris-600 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none" strokeWidth={1.5} aria-hidden />
              </a>
            ))}
          </div>
        </Rail>
      </section>

      {/* Pricing banner */}
      <section className={`${wrap} mt-20`}>
        <div data-reveal className="relative overflow-hidden rounded-2xl bg-deep px-8 py-10 text-white sm:px-12 sm:py-14">
          <div className="relative max-w-xl">
            <Chip tone="dark">Simple pricing</Chip>
            <p className="mt-4 text-[clamp(1.75rem,3.4vw,2.5rem)] font-light leading-tight tracking-tight">One flat price for your whole team. No modules to unlock.</p>
            <p className="mt-4 text-white/70">${PRICING.standardUsd}/month for up to {FREIGHT_PLAN.maxUsers} people, every feature included, {TRIAL_DAYS}-day free trial with no card.</p>
            <a href="#pricing" className={`${btnAqua} mt-7`}>See pricing</a>
          </div>
          <ContainerStack className="absolute -bottom-4 right-6 hidden w-64 md:block lg:w-80" />
        </div>
      </section>

      {/* Big number */}
      <section className={`${wrap} mt-20`}>
        <Rail side="right" className="pt-6 text-center">
          <p className="flex items-center justify-center gap-4 whitespace-nowrap text-[clamp(2.75rem,9vw,6.5rem)] font-light leading-none tracking-tight">
            <FileText className="land-bob hidden size-[0.6em] text-iris-600 sm:block" strokeWidth={1.25} aria-hidden />5 documents
          </p>
          <p className="mt-4 text-muted">from a single shipment record, ready to print or save as PDF.</p>
        </Rail>
      </section>

      {/* Why */}
      <section className={`${wrap} relative mt-20`}>
        <Glow className="left-1/2 top-20 h-96 w-96 bg-iris-100/60" />
        <Rail side="left" className="relative pt-6">
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <Chip>Why Harborline</Chip>
              <Title first="Why small forwarders" accent="switch from spreadsheets" className="mt-4" />
              <p className="mt-5 max-w-md text-muted">Enterprise systems are built for global networks and priced to match. Spreadsheets are free until you count the hours. Harborline sits in between.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className={btnPrimary}>Start free trial</Link>
                <a href={talk} className={btnLight}>Talk to us</a>
              </div>
            </div>
            <div className="space-y-3">
              {REASONS.map(({ icon: Icon, title, text }, i) => (
                <div key={title} data-reveal style={d(i * 100)} className="rounded-2xl bg-gradient-to-br from-white to-iris-50/60 p-6 ring-1 ring-iris-100/70 transition-[box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:shadow-pop motion-reduce:transition-none">
                  <Icon className="size-5 text-iris-600" strokeWidth={1.5} aria-hidden />
                  <p className="mt-3 font-normal text-deep">{title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </Rail>
      </section>

      {/* How it works */}
      <section id="how" className={`${wrap} mt-20 scroll-mt-20`}>
        <Rail side="right" className="pt-6">
          <Chip>How it works</Chip>
          <Title first="Five steps." accent="One record, start to paid." className="mt-4 max-w-3xl" />
          <ol className="mt-12 grid gap-3 md:grid-cols-5">
            {FLOW.map((s, i) => (
              <li key={s.title} data-reveal style={d(i * 110)} className="rounded-2xl bg-[#f6f7fb] p-5 transition-colors duration-300 hover:bg-iris-50 motion-reduce:transition-none">
                <span className="font-mono text-[12px] text-iris-600">0{i + 1}</span>
                <p className="mt-3 text-lg font-normal">{s.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </Rail>
      </section>

      {/* Documents */}
      <section id="documents" className={`${wrap} relative mt-20 scroll-mt-20`}>
        <Glow className="right-1/4 top-32 h-72 w-96 bg-aqua-100/70" />
        <Rail side="left" className="relative pt-6">
          <div className="text-center">
            <Chip>The paperwork</Chip>
            <Title first="The documents your customers expect," accent="filled in for you." className="mx-auto mt-4 max-w-3xl" />
            <p className="mx-auto mt-4 max-w-xl text-muted">Carries your company details and your own terms. Print it, or save it as a PDF.</p>
          </div>
          <div className="mt-12 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {DOCS.map(({ name, note, Doc, tone }, i) => (
              <figure key={name} data-reveal style={d(i * 110)} className={`group flex min-w-0 flex-col rounded-2xl p-5 ${tone}`}>
                <figcaption>
                  <p className="text-[17px] font-normal leading-snug">{name}</p>
                  <p className="mt-1 text-sm leading-snug text-muted">{note}</p>
                </figcaption>
                <div className="mt-5 flex aspect-[210/297] items-end justify-center transition-transform duration-500 group-hover:-translate-y-2 group-hover:-rotate-1 motion-reduce:transition-none">
                  <Doc className={name === "Cargo labels" ? "w-[72%] shadow-card" : "w-full shadow-card"} />
                </div>
              </figure>
            ))}
          </div>
        </Rail>
      </section>

      {/* Pricing */}
      <section id="pricing" className={`${wrap} relative mt-20 scroll-mt-20`}>
        <Glow className="left-1/3 top-28 h-80 w-[36rem] bg-iris-100/60" />
        <Rail side="right" className="relative pt-6">
          <div className="text-center">
            <Chip>Pricing</Chip>
            <Title first="One plan." accent="Three ways to start." className="mt-4" />
            <p className="mx-auto mt-4 max-w-xl text-muted">Every option is the full Freight plan: all features, up to {FREIGHT_PLAN.maxUsers} people, no setup fee, 30-day money-back guarantee.</p>
          </div>
          <div className="mt-12 grid gap-3 lg:grid-cols-3">
            <div data-reveal style={d(0)} className="flex flex-col rounded-2xl bg-white p-7 ring-1 ring-line transition-[box-shadow,translate] duration-300 hover:-translate-y-1 hover:shadow-pop motion-reduce:transition-none">
              <Chip>Try it first</Chip>
              <p className="mt-5 text-xl font-normal">Free trial</p>
              <p className="mt-3"><span className="text-5xl font-light tracking-tight">$0</span><span className="text-muted"> · {TRIAL_DAYS} days</span></p>
              <p className="mt-3 text-sm text-muted">Run real jobs through it before you decide. No card needed.</p>
              <Link href="/signup" className={`${btnLight} mt-8`}>Start free trial</Link>
            </div>

            <div data-reveal style={d(120)} className="relative flex flex-col overflow-hidden rounded-2xl bg-iris-600 p-7 text-white transition-[box-shadow,translate] duration-300 hover:-translate-y-1 hover:shadow-[0_24px_60px_-20px_rgb(22_97_214/0.6)] motion-reduce:transition-none">
              <ContainerStack className="absolute -right-10 -top-6 w-44 opacity-40" />
              <div className="relative">
                <Chip tone="dark"><FoundingCounter /></Chip>
                <p className="mt-5 text-xl font-normal">Founding customer</p>
                <p className="mt-3"><span className="text-5xl font-light tracking-tight">${PRICING.introUsd}</span><span className="text-iris-100">/month · first {PRICING.introCycles * 30} days</span></p>
                <p className="mt-3 text-sm text-iris-100">Then ${PRICING.standardUsd}/month, locked in for as long as you stay. For the first {FOUNDING_N} forwarders, applied automatically at sign-up.</p>
                <ul className="mt-5 space-y-1.5 text-sm text-iris-50">
                  {["A feedback call every two weeks", "Your requests shape the roadmap", "30-day money-back guarantee"].map((f) => <li key={f}>— {f}</li>)}
                </ul>
              </div>
              <Link href="/signup" className={`${btnAqua} relative mt-8`}>Claim a founding spot</Link>
            </div>

            <div data-reveal style={d(240)} className="flex flex-col rounded-2xl bg-white p-7 ring-1 ring-line transition-[box-shadow,translate] duration-300 hover:-translate-y-1 hover:shadow-pop motion-reduce:transition-none">
              <Chip>For the whole team</Chip>
              <p className="mt-5 text-xl font-normal">{FREIGHT_PLAN.name}</p>
              <p className="mt-3"><span className="text-5xl font-light tracking-tight">${PRICING.standardUsd}</span><span className="text-muted">/month</span></p>
              <p className="mt-3 text-sm text-muted">One flat price, not per user. Cancel any time.</p>
              <ul className="mt-5 space-y-1.5 text-sm text-muted">
                {FREIGHT_PLAN.features.map((f) => <li key={f}>— {f}</li>)}
              </ul>
              <a href={talk} className={`${btnLight} mt-8`}>Talk to us first</a>
            </div>
          </div>
        </Rail>
      </section>

      {/* Founding note, in place of customer quotes until we have them */}
      <section className={`${wrap} mt-20`}>
        <div data-reveal className="grid gap-3 lg:grid-cols-[1fr_18rem]">
          <div className="rounded-2xl bg-aqua-200 p-8 sm:p-10">
            <p className="text-[clamp(1.4rem,2.6vw,1.9rem)] font-light leading-snug tracking-tight text-deep">
              We&apos;re looking for our first {FOUNDING_N} forwarding teams. Run your real shipments through Harborline, tell us what slows you down, and we&apos;ll build it with you.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/signup" className={btnPrimary}>Become a founding customer</Link>
              <a href={talk} className={`${pill} bg-white/60 text-deep hover:bg-white`}>Email the founder</a>
            </div>
          </div>
          <div className="flex flex-col justify-between rounded-2xl bg-[#f6f7fb] p-8">
            <Chip>Founding offer</Chip>
            <div>
              <p className="text-5xl font-light tracking-tight">${PRICING.introUsd}</p>
              <p className="mt-1 text-sm text-muted">per month for your first {PRICING.introCycles * 30} days</p>
              <p className="mt-4 font-mono text-[12px] text-iris-700"><FoundingCounter /></p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className={`${wrap} mt-20 scroll-mt-20`}>
        <Rail side="left" className="pt-6">
          <div className="grid gap-10 lg:grid-cols-[18rem_1fr]">
            <div>
              <h2 className="text-[clamp(1.9rem,3.2vw,2.5rem)] font-normal leading-tight tracking-tight">Frequently asked questions</h2>
              <p className="mt-4 text-sm text-muted">Something else? <a href={talk} className="text-iris-600 hover:underline">Email us</a>.</p>
            </div>
            <div className="space-y-2">
              {FAQ.map((f, i) => (
                <details key={f.q} data-reveal style={d(i * 60)} className="group rounded-xl bg-white px-5 py-4 ring-1 ring-line transition-shadow hover:shadow-card open:ring-iris-200">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[15px] text-deep marker:hidden [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full ring-1 ring-iris-600 text-iris-600 transition-transform group-open:rotate-45 motion-reduce:transition-none"><Plus className="size-3" /></span>
                  </summary>
                  <p className="land-in mt-3 max-w-[62ch] text-sm leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </Rail>
      </section>

      {/* Call to action */}
      <section className={`${wrap} mt-20`}>
        <div data-reveal className="relative overflow-hidden rounded-2xl bg-iris-600 px-8 py-12 text-white sm:px-12">
          <div className="relative max-w-xl">
            <p className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-light leading-tight tracking-tight">Send your first quote today.</p>
            <p className="mt-3 text-iris-100">{TRIAL_DAYS}-day free trial. No card. Your data exportable any time.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/signup" className={btnAqua}>Start free trial</Link>
              <a href={talk} className={`${pill} bg-white/15 text-white hover:bg-white/25`}>Contact us</a>
            </div>
          </div>
          <ContainerStack className="absolute -bottom-6 right-8 hidden w-60 opacity-80 md:block lg:w-72" />
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-20 bg-iris-600 text-white">
        <div className={`${wrap} grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr]`}>
          <div>
            <Logo light />
            <p className="mt-4 max-w-xs text-sm text-iris-100">Freight forwarding software for small teams: inquiries, quotes, shipments, documents, tracking and invoices.</p>
            <a href={`mailto:${contact}`} className="mt-5 inline-flex items-center gap-1 font-mono text-[12px] text-aqua-200 hover:text-white">{contact}<ArrowUpRight className="size-3.5" aria-hidden /></a>
          </div>
          <FooterCol title="Product" links={[["Solutions", "#solutions"], ["How it works", "#how"], ["Documents", "#documents"], ["Pricing", "#pricing"]]} />
          <FooterCol title="Get started" links={[["Start free trial", "/signup"], ["Sign in", "/login"], ["FAQ", "#faq"]]} />
          <FooterCol title="Legal" links={[["Terms", "/terms"], ["Privacy", "/privacy"]]} />
        </div>
        <div className="border-t border-white/15">
          <div className={`${wrap} flex flex-wrap items-center justify-between gap-3 py-6`}>
            <span className="font-mono text-[11px] text-iris-100">Built for small freight forwarding teams</span>
            <span className="font-mono text-[11px] text-iris-100">© {new Date().getFullYear()} {APP_NAME}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="font-mono text-[11px] text-iris-200">{title}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {links.map(([label, href]) => (
          <li key={label}>
            {href.startsWith("/") ? <Link href={href} className="hover:text-aqua-200">{label}</Link> : <a href={href} className="hover:text-aqua-200">{label}</a>}
          </li>
        ))}
      </ul>
    </div>
  );
}
