import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { DEFAULT_FOUNDING_CAP as FOUNDING_N, FREIGHT_PLAN, PRICING, TRIAL_DAYS } from "@/lib/plans";
import { PARTS, REASONS } from "@/app/_landing/content";
import { FoundingCounter } from "@/app/_landing/founding-counter";
import { DemoPanel } from "@/app/_landing/demo-panel";
import { btnAqua, btnLight, btnPrimary, Chip, ContainerStack, CtaBand, d, Glow, lift, mailto, Section, SectionHead, softCard, Title, wrap } from "@/app/_landing/ui";

export const metadata: Metadata = {
  title: { absolute: "Harborline · freight forwarding software for small teams" },
  description: "Take a freight job from website inquiry to quote, shipment, Bill of Lading, cargo labels, tracking and invoice. Type it once.",
};

// Signed-in visitors are redirected by src/proxy.ts, so this page reads no cookies and is prerendered at build time.
export default function Home() {
  return (
    <>
      {/* Hero */}
      <section className="relative">
        <Glow className="left-1/2 top-10 h-72 w-[42rem] -translate-x-1/2 bg-iris-100/70" />
        <Glow slow className="left-[60%] top-40 h-56 w-80 bg-mint-100/80" />
        <div className={`${wrap} relative pt-16 text-center lg:pt-24`}>
          <div className="land-in mb-6 flex justify-center" style={d(0)}>
            <Chip><span className="land-dot mr-2 inline-block size-1.5 rounded-full bg-iris-600 align-middle" aria-hidden />Freight forwarding software · air, ocean, road</Chip>
          </div>
          <div className="land-in" style={d(100)}>
            <Title as="h1" first="Type the freight job once." accent="Every document follows." className="mx-auto max-w-4xl text-[clamp(2.5rem,5.6vw,4.25rem)]" />
          </div>
          <p className="land-in mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-muted" style={d(220)}>
            From the inquiry on your website to the quote, Bill of Lading, cargo labels, tracking link and paid invoice, in one simple system built for small forwarding teams.
          </p>
          <div className="land-in mt-8 flex flex-wrap justify-center gap-3" style={d(340)}>
            <Link href="/signup" className={`${btnPrimary} group`}>
              Start {TRIAL_DAYS}-day free trial<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
            </Link>
            <Link href="/how-it-works" className={btnLight}>See how it works</Link>
          </div>
          <p className="land-in mt-4 font-mono text-[12px] text-subtle" style={d(440)}>No card needed · <FoundingCounter /></p>
        </div>

        <div className={`${wrap} land-in relative mt-14`} style={d(520)}>
          <DemoPanel />
        </div>
      </section>

      {/* Solutions preview */}
      <Section glow={<><Glow className="left-1/4 top-24 h-80 w-96 bg-iris-100/60" /><Glow slow className="right-10 top-60 h-72 w-80 bg-mint-100/70" /></>}>
        <SectionHead chip="Solutions" first="Everything a forwarding job needs." accent="Nothing it doesn't." intro="Six parts that work as one, so the details you enter at the start carry all the way to the invoice." />
        <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PARTS.map(({ id, icon: Icon, title, text }, i) => (
            <Link key={id} href={`/solutions#${id}`} data-reveal style={d((i % 3) * 90)} className={`group flex min-h-48 flex-col p-6 hover:ring-iris-200 ${softCard} ${lift}`}>
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-lg font-normal text-deep">{title}</h3>
                <ArrowRight className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-1 group-hover:text-iris-600 motion-reduce:transition-none" aria-hidden />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
              <Icon className="mt-auto size-5 text-iris-600 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none" strokeWidth={1.5} aria-hidden />
            </Link>
          ))}
        </div>
        <div className="mt-8 text-center"><Link href="/solutions" className={btnLight}>Explore all solutions</Link></div>
      </Section>

      {/* Pricing banner */}
      <section className={`${wrap} mt-24`}>
        <div data-reveal className="relative overflow-hidden rounded-2xl bg-deep px-8 py-10 text-white sm:px-12 sm:py-14">
          <div className="relative max-w-xl">
            <Chip tone="dark">Simple pricing</Chip>
            <p className="mt-4 text-[clamp(1.75rem,3.4vw,2.5rem)] font-light leading-tight tracking-tight">One flat price for your whole team. No modules to unlock.</p>
            <p className="mt-4 text-white/70">${PRICING.standardUsd}/month for up to {FREIGHT_PLAN.maxUsers} people, every feature included, {TRIAL_DAYS}-day free trial with no card.</p>
            <Link href="/pricing" className={`${btnAqua} mt-7`}>See pricing</Link>
          </div>
          <ContainerStack className="absolute -bottom-4 right-6 hidden w-64 md:block lg:w-80" />
        </div>
      </section>

      {/* Big number */}
      <Section className="text-center">
        <p className="flex items-center justify-center gap-4 whitespace-nowrap text-[clamp(2.75rem,9vw,6.5rem)] font-light leading-none tracking-tight">
          <FileText className="land-bob hidden size-[0.6em] text-iris-600 sm:block" strokeWidth={1.25} aria-hidden />5 documents
        </p>
        <p className="mt-4 text-muted">from a single shipment record, ready to print or save as PDF.</p>
        <Link href="/how-it-works#documents" className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-iris-600 hover:underline">See the documents<ArrowRight className="size-4" aria-hidden /></Link>
      </Section>

      {/* Why */}
      <Section glow={<Glow className="left-1/2 top-20 h-96 w-96 bg-iris-100/60" />}>
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <Chip>Why Harborline</Chip>
            <Title first="Why small forwarders" accent="switch from spreadsheets" className="mt-4" />
            <p className="mt-5 max-w-md text-muted">Enterprise systems are built for global networks and priced to match. Spreadsheets are free until you count the hours. Harborline sits in between.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className={btnPrimary}>Start free trial</Link>
              <a href={mailto()} className={btnLight}>Talk to us</a>
            </div>
          </div>
          <div className="space-y-3">
            {REASONS.map(({ icon: Icon, title, text }, i) => (
              <div key={title} data-reveal style={d(i * 100)} className={`p-6 ${softCard} ${lift}`}>
                <Icon className="size-5 text-iris-600" strokeWidth={1.5} aria-hidden />
                <p className="mt-3 text-deep">{title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* Founding note, in place of customer quotes until we have them */}
      <section className={`${wrap} mt-24`}>
        <div data-reveal className="grid gap-3 lg:grid-cols-[1fr_18rem]">
          <div className="rounded-2xl bg-aqua-200 p-8 sm:p-10">
            <p className="text-[clamp(1.4rem,2.6vw,1.9rem)] font-light leading-snug tracking-tight text-deep">
              We&apos;re looking for our first {FOUNDING_N} forwarding teams. Run your real shipments through Harborline, tell us what slows you down, and we&apos;ll build it with you.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/signup" className={btnPrimary}>Become a founding customer</Link>
              <a href={mailto()} className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-full bg-white/60 px-5 text-[14px] font-medium text-deep hover:bg-white">Email the founder</a>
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

      <CtaBand text={`${TRIAL_DAYS}-day free trial. No card. Your data exportable any time.`} primary={{ label: "Start free trial", href: "/signup" }} />
    </>
  );
}
