import type { Metadata } from "next";
import Link from "next/link";
import { FreightCalculator } from "./calculator";

export const metadata: Metadata = {
  title: "Free freight calculator: CBM, chargeable weight and container fit",
  description: "Work out cargo volume in CBM, air freight chargeable weight, ocean LCL weight-or-measure, and how many containers you need. Free, no sign-up.",
};

export default function FreightCalculatorPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <p className="font-mono text-xs uppercase tracking-wide text-deep/60">Free tool</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Freight calculator</h1>
      <p className="mt-3 max-w-2xl text-deep/75">Enter your packages to get the volume, the chargeable weight for air freight, the weight-or-measure for ocean LCL, and how full each container would be. Nothing you type leaves your browser.</p>
      <div className="mt-8"><FreightCalculator /></div>
      <div className="mt-10 rounded-2xl bg-deep p-6 text-white">
        <p className="text-lg font-semibold">Forwarder? Put a price calculator on your own website.</p>
        <p className="mt-1 text-white/80">Harborline turns your carriers&apos; rate sheets into instant quotes, and gives your customers a price calculator and a portal of their own.</p>
        <Link href="/signup" className="mt-4 inline-block rounded-lg bg-white px-4 py-2 text-sm font-semibold text-deep">Start a free trial</Link>
      </div>
    </div>
  );
}
