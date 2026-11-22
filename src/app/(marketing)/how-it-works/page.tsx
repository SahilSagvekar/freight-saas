import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { TRIAL_DAYS } from "@/lib/plans";
import { FLOW, ONBOARDING } from "@/app/_landing/content";
import { DemoPanel } from "@/app/_landing/demo-panel";
import { MiniBol, MiniInvoice, MiniLabel, MiniPackingList } from "@/app/_landing/mini-docs";
import { btnLight, btnPrimary, CtaBand, d, Glow, PageHero, Section, SectionHead, wrap } from "@/app/_landing/ui";

export const metadata: Metadata = {
  title: "How it works",
  description: "See how a freight job moves through Harborline: inquiry, quote, shipment, tracking and invoice, with the Bill of Lading, packing list, commercial invoice and cargo labels filled in for you.",
};

const DOCS = [
  { name: "Bill of Lading", note: "Becomes a House Air Waybill by air and a road consignment note by road. Carries your own terms.", Doc: MiniBol, tone: "bg-aqua-100" },
  { name: "Packing list", note: "Pieces, sizes, gross weight and cubic metres, totalled for you.", Doc: MiniPackingList, tone: "bg-lilac-100" },
  { name: "Commercial invoice", note: "HS codes and declared values, ready for your customs broker.", Doc: MiniInvoice, tone: "bg-mint-100" },
  { name: "Cargo labels", note: "100 × 150 mm, one per piece, numbered and QR-coded.", Doc: MiniLabel, tone: "bg-aqua-100" },
];

export default function HowItWorksPage() {
  return (
    <>
      <PageHero chip="How it works" first="Five steps." accent="One record, start to paid." intro="A freight job in Harborline is a single record. Each step adds to it, and every document, status update and invoice reads from it.">
        <Link href="/signup" className={btnPrimary}>Start free trial</Link>
        <a href="#steps" className={btnLight}>Walk through the steps</a>
      </PageHero>

      <section className={`${wrap} land-in relative mt-14`} style={d(480)}>
        <DemoPanel />
      </section>

      {/* The five steps, in depth */}
      <Section id="steps" glow={<Glow className="left-1/3 top-40 h-96 w-96 bg-iris-100/60" />}>
        <SectionHead chip="The job, step by step" first="What your team does." accent="What your customer sees." />
        <ol className="relative mt-14 space-y-3">
          <span aria-hidden className="absolute bottom-6 left-[1.6rem] top-6 hidden w-px bg-gradient-to-b from-iris-200 via-iris-300 to-aqua-300 md:block" />
          {FLOW.map((s, i) => (
            <li key={s.title} data-reveal style={d(60)} className="relative grid gap-4 rounded-2xl bg-white p-6 ring-1 ring-line md:grid-cols-[3.25rem_1fr_1fr] md:gap-8">
              <span className="relative z-10 flex size-10 items-center justify-center rounded-full bg-iris-600 text-sm font-medium text-white ring-4 ring-white">{i + 1}</span>
              <div>
                <h2 className="text-xl font-normal">{s.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.team}</p>
              </div>
              <div className="rounded-xl bg-[#f6f7fb] p-4">
                <p className="font-mono text-[11px] text-iris-600">Your customer</p>
                <p className="mt-1 text-sm leading-relaxed text-deep">{s.customer}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      {/* Documents */}
      <Section id="documents" glow={<Glow slow className="right-1/4 top-32 h-72 w-96 bg-aqua-100/70" />}>
        <SectionHead chip="The paperwork" first="The documents your customers expect," accent="filled in for you." intro="Carries your company details and your own terms. Print it, or download it as a PDF." />
        <div className="mt-12 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {DOCS.map(({ name, note, Doc, tone }, i) => (
            <figure key={name} data-reveal style={d(i * 110)} className={`group flex min-w-0 flex-col rounded-2xl p-5 ${tone}`}>
              <figcaption>
                <p className="text-[17px] leading-snug">{name}</p>
                <p className="mt-1 text-sm leading-snug text-muted">{note}</p>
              </figcaption>
              <div className="mt-5 flex aspect-[210/297] items-end justify-center transition-transform duration-500 group-hover:-translate-y-2 group-hover:-rotate-1 motion-reduce:transition-none">
                <Doc className={name === "Cargo labels" ? "w-[72%] shadow-card" : "w-full shadow-card"} />
              </div>
            </figure>
          ))}
        </div>
      </Section>

      {/* Getting started */}
      <Section>
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <SectionHead center={false} chip="Getting started" first="Live in an afternoon." accent="No implementation project." intro="Most teams send their first real quote the same day they sign up." />
          <ol className="grid gap-3 sm:grid-cols-2">
            {ONBOARDING.map((s, i) => (
              <li key={s.title} data-reveal style={d(i * 100)} className="rounded-2xl bg-gradient-to-br from-white to-iris-50/70 p-6 ring-1 ring-iris-100/70">
                <span className="font-mono text-[12px] text-iris-600">Step {i + 1}</span>
                <p className="mt-2 text-lg">{s.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-10">
          <Link href="/pricing" className="inline-flex items-center gap-1 text-sm font-medium text-iris-600 hover:underline">See what it costs<ArrowRight className="size-4" aria-hidden /></Link>
        </div>
      </Section>

      <CtaBand text={`${TRIAL_DAYS}-day free trial. No card. Your data exportable any time.`} primary={{ label: "Start free trial", href: "/signup" }} />
    </>
  );
}
