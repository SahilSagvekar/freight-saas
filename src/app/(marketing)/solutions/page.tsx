import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { TRIAL_DAYS } from "@/lib/plans";
import { DESKS, MODES, PARTS } from "@/app/_landing/content";
import { btnLight, btnPrimary, Chip, CtaBand, d, Glow, lift, Section, SectionHead, softCard, wrap } from "@/app/_landing/ui";

export const metadata: Metadata = {
  title: "Solutions",
  description: "Freight forwarding software for ocean, air and road forwarders and small teams: website inquiries, quotes, shipments, documents, tracking and invoices.",
};

export default function SolutionsPage() {
  return (
    <>
      <section className="relative">
        <Glow className="left-1/2 top-6 h-72 w-[40rem] -translate-x-1/2 bg-iris-100/70" />
        <Glow slow className="left-[62%] top-32 h-52 w-72 bg-mint-100/80" />
        <div className={`${wrap} relative pt-16 text-center lg:pt-20`}>
          <div className="land-in flex justify-center" style={d(0)}><Chip>Solutions</Chip></div>
          <h1 className="land-in mx-auto mt-5 max-w-4xl text-[clamp(2.4rem,5vw,3.9rem)] font-normal leading-[1.1] tracking-[-0.02em] text-balance" style={d(100)}>
            Built for the way your team <span className="block text-iris-600">forwards freight.</span>
          </h1>
          <p className="land-in mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-muted" style={d(220)}>
            Whatever you move and however your office is split, Harborline takes the same job from first inquiry to paid invoice, without retyping it along the way.
          </p>
          <div className="land-in mt-8 flex flex-wrap justify-center gap-2" style={d(340)}>
            {MODES.map((m) => (
              <a key={m.id} href={`#${m.id}`} className="rounded-full bg-white px-4 py-2 text-sm text-deep ring-1 ring-line transition-colors hover:text-iris-700 hover:ring-iris-200 motion-reduce:transition-none">{m.short}</a>
            ))}
          </div>
        </div>
      </section>

      {/* By mode */}
      <Section>
        <SectionHead chip="By mode" first="Air, ocean and road." accent="One way of working." intro="The same shipment record adapts to the mode, so your team learns one screen instead of three systems." />
        <div className="mt-12 grid gap-3 md:grid-cols-2">
          {MODES.map(({ id, icon: Icon, title, text, points }, i) => (
            <article key={id} id={id} data-reveal style={d((i % 2) * 110)} className={`scroll-mt-24 p-7 ${softCard} ${lift}`}>
              <span className="flex size-11 items-center justify-center rounded-xl bg-white text-iris-600 ring-1 ring-iris-100"><Icon className="size-5" strokeWidth={1.5} aria-hidden /></span>
              <h2 className="mt-5 text-xl font-normal">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
              <ul className="mt-5 space-y-2 border-t border-iris-100 pt-5 text-sm">
                {points.map((p) => <li key={p} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-iris-600" aria-hidden />{p}</li>)}
              </ul>
            </article>
          ))}
        </div>
      </Section>

      {/* By desk */}
      <section className={`${wrap} mt-24`}>
        <div data-reveal className="rounded-2xl bg-deep p-8 text-white lg:p-12">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <Chip tone="dark">By desk</Chip>
              <h2 className="mt-4 text-3xl font-light leading-tight tracking-tight text-balance">One record your whole office works from.</h2>
              <p className="mt-4 text-white/70">Each person sees the screens their role needs, and nobody types the same details twice.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-8">
              {DESKS.map(({ icon: Icon, title, text }, i) => (
                <div key={title} data-reveal style={d(i * 100)} className="rounded-xl border border-white/10 bg-white/5 p-5 transition-colors hover:bg-white/10 motion-reduce:transition-none">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-aqua-300/15 text-aqua-200"><Icon className="size-5" aria-hidden /></span>
                  <p className="mt-4">{title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-white/65">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* The six parts */}
      <Section glow={<><Glow className="left-1/4 top-24 h-80 w-96 bg-iris-100/60" /><Glow slow className="right-10 top-72 h-72 w-80 bg-mint-100/70" /></>}>
        <SectionHead chip="What's inside" first="Six parts." accent="One connected job." intro="Each part hands its details to the next, so a website inquiry becomes a quote, a shipment, documents and an invoice." />
        <div className="mt-12 space-y-3">
          {PARTS.map(({ id, icon: Icon, title, text, points }, i) => (
            <article key={id} id={id} data-reveal style={d(60)} className={`grid scroll-mt-24 gap-6 bg-white p-7 ring-1 ring-line md:grid-cols-[3rem_1fr_1fr] md:items-start ${lift} rounded-2xl`}>
              <span className="flex size-11 items-center justify-center rounded-xl bg-iris-50 text-iris-600"><Icon className="size-5" strokeWidth={1.5} aria-hidden /></span>
              <div>
                <p className="font-mono text-[12px] text-iris-600">0{i + 1}</p>
                <h2 className="mt-1 text-xl font-normal">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
              </div>
              <ul className="space-y-2 text-sm md:pt-6">
                {points.map((p) => <li key={p} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-iris-600" aria-hidden />{p}</li>)}
              </ul>
            </article>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/how-it-works" className={btnPrimary}>See how a job flows</Link>
          <Link href="/pricing" className={btnLight}>See pricing</Link>
        </div>
      </Section>

      <CtaBand title="Try it on your next real shipment." text={`${TRIAL_DAYS}-day free trial. No card. Set up in an afternoon.`} primary={{ label: "Start free trial", href: "/signup" }} />
    </>
  );
}
