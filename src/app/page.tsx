import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Clock,
  FileText,
  Inbox,
  MapPin,
  Plane,
  Receipt,
  ShieldCheck,
  Ship,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { DEFAULT_FOUNDING_CAP as FOUNDING_N, PRICING, FREIGHT_PLAN, TRIAL_DAYS } from "@/lib/plans";
import { APP_NAME } from "@/lib/utils";
import { body } from "./_landing/fonts";
import { FoundingCounter } from "./_landing/founding-counter";
import { FreightDemo } from "./_landing/freight-demo";
import { MiniBol, MiniInvoice, MiniLabel, MiniPackingList } from "./_landing/mini-docs";

export const metadata: Metadata = {
  title: { absolute: "Harborline · freight forwarding software for small teams" },
  description: "Take a freight job from website inquiry to quote, shipment, Bill of Lading, cargo labels, tracking and invoice. Type it once.",
};

type Solution = { icon: LucideIcon; title: string; text: string; points: string[] };

/** Who Harborline is for, by the kind of freight they move. */
const BY_BUSINESS: Solution[] = [
  { icon: Ship, title: "Ocean forwarders and NVOCCs", text: "Run FCL and LCL jobs without retyping the Bill of Lading.", points: ["House and master B/L numbers", "Container and seal on every document", "Cubic metres worked out per line"] },
  { icon: Plane, title: "Air freight", text: "Quote, book and label air cargo from one record.", points: ["HAWB and MAWB references", "Chargeable weight at 167 kg per m³", "Numbered, QR-coded labels"] },
  { icon: Truck, title: "Road and cross-border", text: "Door-to-door jobs with the same paperwork and tracking.", points: ["Road consignment notes", "Pickup and delivery status", "Tracking link for your customer"] },
  { icon: Users, title: "Small teams moving off spreadsheets", text: "Replace Word templates, Excel and email threads in an afternoon.", points: ["Import past jobs from a spreadsheet", "Roles for sales, ops and accounts", "Up to 10 people on one flat price"] },
];

/** The same product seen from each desk in a forwarding office. */
const BY_TEAM: Solution[] = [
  { icon: Inbox, title: "Sales", text: "Website inquiries land in one inbox and become quotes in minutes.", points: [] },
  { icon: FileText, title: "Operations", text: "Shipments, packages, parties and status in one place, with documents that fill themselves in.", points: [] },
  { icon: MapPin, title: "Customer service", text: "Customers follow a tracking link or scan the label instead of calling you.", points: [] },
  { icon: Receipt, title: "Accounts", text: "Invoices made from the shipment, with due dates, overdue flags and paid status.", points: [] },
];

const FLOW = [
  { title: "Inquiry", text: "Lands in your inbox from the form on your website." },
  { title: "Quote", text: "Built from the inquiry: charges, tax and a valid-until date." },
  { title: "Shipment", text: "The accepted quote becomes the job: parties, packages, container." },
  { title: "Tracking", text: "Picked up, in transit, arrived, cleared, delivered." },
  { title: "Invoice", text: "Made from the shipment, then marked paid." },
];

const DOCS = [
  { name: "Bill of Lading", note: "Becomes a House Air Waybill by air and a Road Consignment Note by road. Carries your own terms.", Doc: MiniBol },
  { name: "Packing list", note: "Pieces, sizes, gross weight and cubic metres, totalled for you.", Doc: MiniPackingList },
  { name: "Commercial invoice", note: "HS codes and declared values, ready for customs.", Doc: MiniInvoice },
  { name: "Cargo labels", note: "100 × 150 mm, one per piece, numbered and QR-coded.", Doc: MiniLabel },
];

const TRUST: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Clock, title: "Live in an afternoon", text: "Sign up, add your company details and send your first quote the same day." },
  { icon: ShieldCheck, title: "Your data stays yours", text: "Each company is kept separate inside the database itself. Export to CSV any time." },
  { icon: Receipt, title: "One clear price", text: `$${PRICING.standardUsd}/month for the whole team. No setup fee, no per-user charges.` },
  { icon: Check, title: "30-day money-back", text: "If it isn't working for you, email us within 30 days of paying and we refund it." },
];

const COMPARE = [
  { q: "Time to get started", suite: "Often weeks of setup and training", sheets: "Today", us: "An afternoon" },
  { q: "Typing per job", suite: "Once, across many screens", sheets: "Again for every document", us: "Once" },
  { q: "Customer tracking", suite: "Usually an extra module", sheets: "Phone calls and emails", us: "A link and a QR code" },
  { q: "Cost", suite: "Priced for large forwarders", sheets: "Free, plus your hours", us: `$${PRICING.standardUsd}/month, flat` },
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

const container = "mx-auto max-w-6xl px-6";
const primary = "inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-600 px-6 text-base font-medium text-white shadow-sm transition-colors hover:bg-brand-700 active:bg-brand-800 motion-reduce:transition-none";
const secondary = "inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-line-strong bg-white px-6 text-base font-medium text-navy-900 transition-colors hover:border-brand-300 hover:text-brand-700 motion-reduce:transition-none";
const eyebrow = "text-sm font-semibold uppercase tracking-[0.12em] text-brand-600";
const h2 = "text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-[1.1] tracking-tight text-navy-900 text-balance";
const lead = "text-lg leading-relaxed text-muted";

/** A shipping carton with its label: the mark. */
function Mark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M3 7.5 12 12l9-4.5M12 12v9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <rect x="14.5" y="13" width="4" height="3" rx="0.5" className="fill-brand-400" transform="rotate(-27 16.5 14.5)" />
    </svg>
  );
}

function SectionHeading({ kicker, title, text, center = false }: { kicker: string; title: string; text?: string; center?: boolean }) {
  return (
    <div className={center ? "mx-auto max-w-3xl text-center" : "max-w-3xl"}>
      <p className={eyebrow}>{kicker}</p>
      <h2 className={`${h2} mt-3`}>{title}</h2>
      {text && <p className={`${lead} mt-4`}>{text}</p>}
    </div>
  );
}

// Signed-in visitors are redirected by src/proxy.ts, so this page reads no cookies and is prerendered at build time.
export default function Home() {
  const contact = process.env.CONTACT_EMAIL ?? "support@example.com";
  const talk = `mailto:${contact}?subject=Harborline`;

  return (
    <div className={`${body.className} bg-white text-navy-900`}>
      {/* Announcement bar */}
      <div className="bg-navy-950 text-white">
        <div className={`${container} flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-2.5 text-center text-sm`}>
          <span className="font-medium">Founding offer: ${PRICING.introUsd}/month for your first {PRICING.introCycles * 30} days.</span>
          <span className="text-brand-200"><FoundingCounter /></span>
          <Link href="/signup" className="inline-flex items-center gap-1 font-medium text-brand-200 hover:text-white">Claim yours <ArrowRight className="size-3.5" aria-hidden /></Link>
        </div>
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/75">
        <div className={`${container} flex h-16 items-center justify-between`}>
          <Link href="/" className="flex items-center gap-2 text-xl font-semibold tracking-tight text-navy-900">
            <span className="flex size-9 items-center justify-center rounded-lg bg-brand-600 text-white"><Mark className="size-5" /></span>
            {APP_NAME}
          </Link>
          <nav className="flex items-center gap-6 text-sm font-medium">
            <a href="#solutions" className="hidden text-muted hover:text-brand-700 md:block">Solutions</a>
            <a href="#how" className="hidden text-muted hover:text-brand-700 md:block">How it works</a>
            <a href="#documents" className="hidden text-muted hover:text-brand-700 md:block">Documents</a>
            <a href="#pricing" className="hidden text-muted hover:text-brand-700 md:block">Pricing</a>
            <a href="#faq" className="hidden text-muted hover:text-brand-700 lg:block">FAQ</a>
            <Link href="/login" className="text-navy-900 hover:text-brand-700">Sign in</Link>
            <Link href="/signup" className="hidden h-10 items-center rounded-lg bg-brand-600 px-4 text-white shadow-sm hover:bg-brand-700 sm:inline-flex">Start free trial</Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-brand-50 via-white to-white" />
        <div aria-hidden className="pointer-events-none absolute -right-48 -top-48 size-[36rem] rounded-full bg-brand-100/60 blur-3xl" />
        <div className={`${container} relative grid items-center gap-14 pb-20 pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,32rem)] lg:pb-28 lg:pt-20`}>
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white px-3 py-1 text-sm font-medium text-brand-700 shadow-sm">
              <span className="size-1.5 rounded-full bg-brand-500" aria-hidden />
              Freight forwarding software for air, ocean and road
            </p>
            <h1 className="mt-6 text-[clamp(2.75rem,6vw,4.5rem)] font-semibold leading-[1.02] tracking-tight text-navy-900 text-balance">
              Type the job once. <span className="text-brand-600">Every document follows.</span>
            </h1>
            <p className={`${lead} mt-6 max-w-[36rem]`}>
              From the inquiry on your website to the quote, the Bill of Lading, the cargo labels and the paid invoice, without copying a field between Word, Excel and email.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/signup" className={primary}>Start your {TRIAL_DAYS}-day free trial <ArrowRight className="size-4" aria-hidden /></Link>
              <a href="#how" className={secondary}>See how it works</a>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
              {["No card needed", "Set up in an afternoon", "30-day money-back guarantee"].map((t) => (
                <li key={t} className="flex items-center gap-2"><Check className="size-4 text-brand-600" aria-hidden />{t}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-white p-2 shadow-[0_24px_64px_-24px_rgb(10_32_54/0.25)]">
            <FreightDemo />
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="border-y border-line bg-canvas">
        <div className={`${container} grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4`}>
          {TRUST.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white text-brand-600 shadow-card ring-1 ring-line"><Icon className="size-5" aria-hidden /></span>
              <div>
                <p className="font-semibold text-navy-900">{title}</p>
                <p className="mt-1 text-sm leading-snug text-muted">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Solutions */}
      <section id="solutions" className="scroll-mt-20 py-20 lg:py-28">
        <div className={container}>
          <SectionHeading center kicker="Solutions" title="Built around the way your forwarding business works" text="Whatever you move and however big your team is, Harborline takes the same job from first inquiry to paid invoice." />

          <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {BY_BUSINESS.map(({ icon: Icon, title, text, points }) => (
              <article key={title} className="group flex flex-col rounded-2xl border border-line bg-white p-6 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-pop motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                <span className="flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><Icon className="size-6" aria-hidden /></span>
                <h3 className="mt-5 text-lg font-semibold leading-snug text-navy-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
                <ul className="mt-5 space-y-2 border-t border-line pt-5 text-sm">
                  {points.map((p) => (
                    <li key={p} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /><span>{p}</span></li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <div className="mt-16 rounded-2xl bg-navy-900 p-8 text-white lg:p-12">
            <div className="grid gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <p className="text-sm font-semibold uppercase tracking-[0.12em] text-brand-300">For every desk</p>
                <h3 className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-balance">One record your whole office works from.</h3>
                <p className="mt-4 text-brand-100/80">Each person sees the screens their role needs, and nobody types the same details twice.</p>
              </div>
              <div className="grid gap-6 sm:grid-cols-2 lg:col-span-8">
                {BY_TEAM.map(({ icon: Icon, title, text }) => (
                  <div key={title} className="rounded-xl border border-white/10 bg-white/5 p-5">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-brand-500/20 text-brand-200"><Icon className="size-5" aria-hidden /></span>
                    <p className="mt-4 font-semibold">{title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-brand-100/75">{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20 bg-canvas py-20 lg:py-28">
        <div className={container}>
          <SectionHeading kicker="How it works" title="Five steps, one record, from first email to paid." />
          <ol className="mt-14 grid gap-6 md:grid-cols-5">
            {FLOW.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-line bg-white p-6 shadow-card">
                <span className="flex size-9 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{i + 1}</span>
                <h3 className="mt-4 text-lg font-semibold text-navy-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.text}</p>
                {i < FLOW.length - 1 && <ArrowRight aria-hidden className="absolute -right-5 top-1/2 hidden size-4 -translate-y-1/2 text-brand-300 md:block" />}
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Documents */}
      <section id="documents" className="scroll-mt-20 py-20 lg:py-28">
        <div className={container}>
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <SectionHeading kicker="The paperwork" title="Four documents from one shipment." />
            </div>
            <p className={`${lead} max-w-[34rem] lg:col-span-5`}>
              Enter the shipper, consignee and packages once. The paperwork fills itself in, and prints or saves as a PDF.
            </p>
          </div>
          <div className="mt-14 grid grid-cols-2 gap-6 lg:grid-cols-4">
            {DOCS.map(({ name, note, Doc }) => (
              <figure key={name} className="flex min-w-0 flex-col rounded-2xl border border-line bg-canvas p-5">
                <div className="flex aspect-[210/297] items-end justify-center">
                  <Doc className={name === "Cargo labels" ? "w-[72%]" : "w-full"} />
                </div>
                <figcaption className="mt-5">
                  <p className="text-lg font-semibold text-navy-900">{name}</p>
                  <p className="mt-1 text-sm leading-snug text-muted">{note}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison */}
      <section className="border-t border-line bg-canvas py-20 lg:py-28">
        <div className={container}>
          <SectionHeading kicker="Who it is for" title="Built for teams of 2 to 20, not enterprise budgets." />
          <div className="mt-12 overflow-x-auto rounded-2xl border border-line bg-white shadow-card">
            <table className="w-full min-w-[40rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-line text-sm">
                  <th className="px-6 py-4 font-medium text-muted" scope="col"><span className="sr-only">Question</span></th>
                  <th className="px-6 py-4 font-medium text-muted" scope="col">Enterprise forwarding suites</th>
                  <th className="px-6 py-4 font-medium text-muted" scope="col">Spreadsheets and templates</th>
                  <th className="bg-brand-50 px-6 py-4 font-semibold text-brand-700" scope="col">{APP_NAME}</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE.map((r) => (
                  <tr key={r.q} className="border-b border-line last:border-0">
                    <th className="px-6 py-4 font-medium" scope="row">{r.q}</th>
                    <td className="px-6 py-4 text-muted">{r.suite}</td>
                    <td className="px-6 py-4 text-muted">{r.sheets}</td>
                    <td className="bg-brand-50/60 px-6 py-4 font-semibold text-navy-900">
                      <span className="inline-flex items-center gap-2"><Check className="size-4 text-brand-600" aria-hidden />{r.us}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Pricing, shown as ways to start rather than a price grid */}
      <section id="pricing" className="scroll-mt-20 py-20 lg:py-28">
        <div className={container}>
          <SectionHeading center kicker="Pricing" title="One plan, three ways to start" text={`Every option is the full Freight plan: all features, up to ${FREIGHT_PLAN.maxUsers} people, no setup fee.`} />

          <div className="mt-14 grid gap-6 lg:grid-cols-3">
            <div className="flex flex-col rounded-2xl border border-line bg-white p-8 shadow-card">
              <p className="text-sm font-semibold text-brand-600">Try it first</p>
              <h3 className="mt-2 text-2xl font-semibold text-navy-900">Free trial</h3>
              <p className="mt-4"><span className="text-4xl font-semibold tracking-tight">$0</span><span className="text-muted"> for {TRIAL_DAYS} days</span></p>
              <p className="mt-3 text-sm text-muted">Run real jobs through it before you decide. No card needed.</p>
              <Link href="/signup" className={`${secondary} mt-8`}>Start free trial</Link>
            </div>

            <div className="relative flex flex-col rounded-2xl bg-brand-600 p-8 text-white shadow-[0_24px_64px_-24px_rgb(29_98_173/0.6)] ring-1 ring-brand-700">
              <span className="absolute -top-3 left-8 rounded-full bg-navy-900 px-3 py-1 text-xs font-semibold"><FoundingCounter /></span>
              <p className="text-sm font-semibold text-brand-100">For the first {FOUNDING_N} forwarders</p>
              <h3 className="mt-2 text-2xl font-semibold">Founding customer</h3>
              <p className="mt-4"><span className="text-4xl font-semibold tracking-tight">${PRICING.introUsd}</span><span className="text-brand-100">/month for {PRICING.introCycles * 30} days</span></p>
              <p className="mt-3 text-sm text-brand-100">Then ${PRICING.standardUsd}/month, locked in for as long as you stay. Applied automatically when you sign up.</p>
              <ul className="mt-6 space-y-2 text-sm">
                {["A feedback call every two weeks", "Your requests shape what we build next", "30-day money-back guarantee"].map((f) => (
                  <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-brand-200" aria-hidden />{f}</li>
                ))}
              </ul>
              <Link href="/signup" className="mt-8 inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-white px-6 text-base font-medium text-brand-700 transition-colors hover:bg-brand-50 motion-reduce:transition-none">
                Claim a founding spot <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>

            <div className="flex flex-col rounded-2xl border border-line bg-white p-8 shadow-card">
              <p className="text-sm font-semibold text-brand-600">For your whole team</p>
              <h3 className="mt-2 text-2xl font-semibold text-navy-900">Freight</h3>
              <p className="mt-4"><span className="text-4xl font-semibold tracking-tight">${PRICING.standardUsd}</span><span className="text-muted">/month</span></p>
              <p className="mt-3 text-sm text-muted">One flat price, not per user. Cancel any time.</p>
              <ul className="mt-6 space-y-2 text-sm">
                {FREIGHT_PLAN.features.map((f) => (
                  <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />{f}</li>
                ))}
              </ul>
              <a href={talk} className={`${secondary} mt-8`}>Talk to us first</a>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-line bg-canvas py-20 lg:py-28">
        <div className={`${container} grid gap-12 lg:grid-cols-12`}>
          <div className="lg:col-span-4">
            <SectionHeading kicker="FAQ" title="Questions forwarders ask" />
            <p className="mt-4 text-muted">Something else? <a href={talk} className="font-medium text-brand-700 hover:underline">Email us</a>.</p>
          </div>
          <div className="space-y-3 lg:col-span-8">
            {FAQ.map((f) => (
              <details key={f.q} className="group rounded-xl border border-line bg-white px-6 py-5 shadow-card open:border-brand-200">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-6 font-medium text-navy-900 marker:hidden [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
                </summary>
                <p className="mt-3 max-w-[60ch] text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Final call to action */}
      <section className="bg-gradient-to-br from-brand-700 via-brand-600 to-brand-500">
        <div className={`${container} flex flex-col items-start justify-between gap-8 py-16 text-white lg:flex-row lg:items-center`}>
          <div>
            <h2 className="text-[clamp(1.75rem,3.5vw,2.5rem)] font-semibold leading-tight tracking-tight text-balance">Send your first quote today.</h2>
            <p className="mt-2 text-brand-100">{TRIAL_DAYS}-day free trial. No card. Your data exportable any time.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-white px-6 text-base font-medium text-brand-700 shadow-sm transition-colors hover:bg-brand-50 motion-reduce:transition-none">
              Start free trial <ArrowRight className="size-4" aria-hidden />
            </Link>
            <a href={talk} className="inline-flex h-12 items-center justify-center rounded-lg border border-white/40 px-6 text-base font-medium text-white transition-colors hover:bg-white/10 motion-reduce:transition-none">Email us</a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-navy-950 text-brand-100/70">
        <div className={`${container} grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4`}>
          <div>
            <Link href="/" className="flex items-center gap-2 text-lg font-semibold text-white">
              <span className="flex size-8 items-center justify-center rounded-lg bg-brand-600"><Mark className="size-4" /></span>
              {APP_NAME}
            </Link>
            <p className="mt-4 max-w-xs text-sm">Freight forwarding software for small teams: inquiries, quotes, shipments, documents, tracking and invoices.</p>
          </div>
          <FooterCol title="Product" links={[["How it works", "#how"], ["Documents", "#documents"], ["Pricing", "#pricing"], ["FAQ", "#faq"]]} />
          <FooterCol title="Solutions" links={[["Ocean freight", "#solutions"], ["Air freight", "#solutions"], ["Road and cross-border", "#solutions"], ["Small teams", "#solutions"]]} />
          <FooterCol title="Company" links={[["Sign in", "/login"], ["Start free trial", "/signup"], ["Terms", "/terms"], ["Privacy", "/privacy"], [contact, `mailto:${contact}`]]} />
        </div>
        <div className="border-t border-white/10">
          <div className={`${container} py-6 text-sm`}>© {new Date().getFullYear()} {APP_NAME}</div>
        </div>
      </footer>
    </div>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="text-sm font-semibold text-white">{title}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {links.map(([label, href]) => (
          <li key={label}>
            {href.startsWith("/") ? <Link href={href} className="hover:text-white">{label}</Link> : <a href={href} className="hover:text-white">{label}</a>}
          </li>
        ))}
      </ul>
    </div>
  );
}
