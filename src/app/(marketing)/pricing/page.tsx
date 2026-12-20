import type { Metadata } from "next";
import Link from "next/link";
import { Check, Plus, ShieldCheck } from "lucide-react";
import { DEFAULT_FOUNDING_CAP as FOUNDING_N, FREIGHT_PLAN, PRICING, TRIAL_DAYS } from "@/lib/plans";
import { COMPARE, FAQ } from "@/app/_landing/content";
import { FoundingCounter } from "@/app/_landing/founding-counter";
import { btnAqua, btnLight, Chip, ContainerStack, CtaBand, d, Glow, lift, mailto, PageHero, Section, SectionHead, wrap } from "@/app/_landing/ui";

export const metadata: Metadata = {
  title: "Pricing",
  description: `One plan for freight forwarders: $${PRICING.standardUsd}/month for up to ${FREIGHT_PLAN.maxUsers} people, every feature included. ${TRIAL_DAYS}-day free trial, no card, 30-day money-back guarantee.`,
};

const INCLUDED = [
  "Rate management and instant quotes",
  "AI rate-sheet import and rate requests to carriers",
  "Margins and minimum-margin checks",
  "Customer portal and website price calculator",
  "Offices and partner agents",
  "Analytics: win rate, lanes, customers",
  "Website inquiry form and inbox",
  "Quotes, shipments and invoices",
  "Bill of Lading, HAWB and road notes",
  "Packing lists and commercial invoices",
  "Numbered, QR-coded cargo labels",
  "Customer tracking links",
  "CSV import and export",
  "Roles for sales, ops and accounts",
  `Up to ${FREIGHT_PLAN.maxUsers} people`,
  "Email support",
];

export default function PricingPage() {
  return (
    <>
      <PageHero chip="Pricing" first="One plan." accent="Three ways to start." intro={`Every option is the full Freight plan: all features, up to ${FREIGHT_PLAN.maxUsers} people, no setup fee and a 30-day money-back guarantee.`} />

      {/* Plans */}
      <section id="plans" className={`${wrap} relative mt-14 scroll-mt-24`}>
        <Glow className="left-1/3 top-10 h-80 w-[36rem] bg-iris-100/60" />
        <div className="relative grid gap-3 lg:grid-cols-3">
          <div data-reveal style={d(0)} className={`flex flex-col rounded-2xl bg-white p-7 ring-1 ring-line ${lift}`}>
            <Chip>Try it first</Chip>
            <p className="mt-5 text-xl">Free trial</p>
            <p className="mt-3"><span className="text-5xl font-light tracking-tight">$0</span><span className="text-muted"> · {TRIAL_DAYS} days</span></p>
            <p className="mt-3 text-sm text-muted">Run real jobs through it before you decide. No card needed. Everything is included while you try it.</p>
            <div className="mt-auto pt-8"><Link href="/signup" className={`${btnLight} w-full`}>Start free trial</Link></div>
          </div>

          <div data-reveal style={d(120)} className="relative flex flex-col overflow-hidden rounded-2xl bg-iris-600 p-7 text-white transition-[box-shadow,translate] duration-300 hover:-translate-y-1 hover:shadow-[0_24px_60px_-20px_rgb(22_97_214/0.6)] motion-reduce:transition-none">
            <ContainerStack className="absolute -right-10 -top-6 w-44 opacity-40" />
            <div className="relative">
              <Chip tone="dark"><FoundingCounter /></Chip>
              <p className="mt-5 text-xl">Founding customer</p>
              <p className="mt-3"><span className="text-5xl font-light tracking-tight">${PRICING.introUsd}</span><span className="text-iris-100">/month · first {PRICING.introCycles * 30} days</span></p>
              <p className="mt-3 text-sm text-iris-100">Then ${PRICING.standardUsd}/month, locked in for as long as you stay. For the first {FOUNDING_N} forwarders, applied automatically at sign-up.</p>
              <ul className="mt-5 space-y-1.5 text-sm text-iris-50">
                {["A feedback call every two weeks", "Your requests shape the roadmap", "30-day money-back guarantee"].map((f) => <li key={f}>— {f}</li>)}
              </ul>
            </div>
            <Link href="/signup" className={`${btnAqua} relative mt-8`}>Claim a founding spot</Link>
          </div>

          <div data-reveal style={d(240)} className={`flex flex-col rounded-2xl bg-white p-7 ring-1 ring-line ${lift}`}>
            <Chip>For the whole team</Chip>
            <p className="mt-5 text-xl">{FREIGHT_PLAN.name}</p>
            <p className="mt-3"><span className="text-5xl font-light tracking-tight">${PRICING.standardUsd}</span><span className="text-muted">/month</span></p>
            <p className="mt-3 text-sm text-muted">One flat price, not per user. Cancel any time from the billing page.</p>
            <div className="mt-auto pt-8"><a href={mailto()} className={`${btnLight} w-full`}>Talk to us first</a></div>
          </div>
        </div>
      </section>

      {/* What's included */}
      <Section>
        <div className="grid gap-10 rounded-2xl bg-[#f6f7fb] p-8 sm:p-10 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <Chip>Every plan includes</Chip>
            <h2 className="mt-4 text-[clamp(1.75rem,3vw,2.25rem)] font-normal leading-tight tracking-tight">No modules. <span className="text-iris-600">No add-ons.</span></h2>
            <p className="mt-3 text-sm text-muted">Trial, founding and standard customers all get the same product.</p>
          </div>
          <ul className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {INCLUDED.map((f, i) => (
              <li key={f} data-reveal style={d(i * 40)} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-iris-600" aria-hidden />{f}</li>
            ))}
          </ul>
        </div>
      </Section>

      {/* Comparison */}
      <Section>
        <SectionHead chip="Compare" first="Built for teams of 2 to 20," accent="not enterprise budgets." />
        <div className="mt-12 overflow-x-auto rounded-2xl bg-white ring-1 ring-line">
          <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="px-6 py-4 font-normal text-muted" scope="col"><span className="sr-only">Question</span></th>
                <th className="px-6 py-4 font-normal text-muted" scope="col">Enterprise forwarding suites</th>
                <th className="px-6 py-4 font-normal text-muted" scope="col">Spreadsheets and templates</th>
                <th className="bg-iris-50 px-6 py-4 font-medium text-iris-700" scope="col">Harborline</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((r) => (
                <tr key={r.q} className="border-b border-line last:border-0">
                  <th className="px-6 py-4 font-normal" scope="row">{r.q}</th>
                  <td className="px-6 py-4 text-muted">{r.suite}</td>
                  <td className="px-6 py-4 text-muted">{r.sheets}</td>
                  <td className="bg-iris-50/60 px-6 py-4 font-medium"><span className="inline-flex items-center gap-2"><Check className="size-4 text-iris-600" aria-hidden />{r.us}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* Guarantee */}
      <section className={`${wrap} mt-24`}>
        <div data-reveal className="flex flex-col items-start gap-6 rounded-2xl bg-aqua-200 p-8 sm:flex-row sm:items-center sm:p-10">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white text-iris-600"><ShieldCheck className="size-7" strokeWidth={1.5} aria-hidden /></span>
          <div>
            <p className="text-2xl font-light tracking-tight">30-day money-back guarantee on every payment.</p>
            <p className="mt-2 max-w-2xl text-sm text-deep/75">If Harborline isn&apos;t working for you, email us within 30 days of paying and we&apos;ll refund that payment. If you stop paying, your account becomes read-only and your data stays exportable.</p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <Section id="faq">
        <div className="grid gap-10 lg:grid-cols-[18rem_1fr]">
          <div>
            <h2 className="text-[clamp(1.9rem,3.2vw,2.5rem)] font-normal leading-tight tracking-tight">Frequently asked questions</h2>
            <p className="mt-4 text-sm text-muted">Something else? <a href={mailto()} className="text-iris-600 hover:underline">Email us</a>.</p>
          </div>
          <div className="space-y-2">
            {FAQ.map((f, i) => (
              <details key={f.q} data-reveal style={d(i * 60)} className="group rounded-xl bg-white px-5 py-4 ring-1 ring-line transition-shadow hover:shadow-card open:ring-iris-200">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[15px] text-deep marker:hidden [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full text-iris-600 ring-1 ring-iris-600 transition-transform group-open:rotate-45 motion-reduce:transition-none"><Plus className="size-3" /></span>
                </summary>
                <p className="land-in mt-3 max-w-[62ch] text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </Section>

      <CtaBand title="Start with the free trial." text={`${TRIAL_DAYS} days, no card, every feature. Decide once you've run real jobs through it.`} primary={{ label: "Start free trial", href: "/signup" }} />
    </>
  );
}
