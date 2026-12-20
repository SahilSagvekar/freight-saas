import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EstimateTable } from "@/components/portal/estimate-table";
import { Field, Input, Select } from "@/components/ui/field";
import { withTenant } from "@/db";
import { MODE_LABELS } from "@/lib/domain";
import { formatMoney } from "@/lib/money";
import { isShipmentMode, SHIPMENT_MODES } from "@/lib/shipment";
import { localDateString } from "@/lib/tz";
import { loadCalculatorOperator } from "@/server/calculator";
import { customerEstimates } from "@/server/pricing";
import { LeadForm } from "./lead-form";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/calculate/[slug]">): Promise<Metadata> {
  const op = await loadCalculatorOperator((await params).slug);
  return { title: op ? `Freight price calculator · ${op.name}` : "Not found" };
}

type SP = { mode?: string; from?: string; to?: string; containers?: string; kg?: string; cbm?: string };
const num = (v?: string) => (v && Number(v) > 0 ? Number(v) : undefined);

/** Embeddable on the operator's website (see next.config.ts). Shows sell estimates only, then asks for contact details. */
export default async function CalculatorPage({ params, searchParams }: PageProps<"/calculate/[slug]"> & { searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const op = await loadCalculatorOperator(slug);
  if (!op) notFound();
  const mode = isShipmentMode(sp.mode) ? sp.mode : null;
  const asked = Boolean(mode && sp.from && sp.to);
  const rows = asked ? await withTenant(op.id, (tx) => customerEstimates(tx, { mode: mode!, origin: sp.from!, destination: sp.to!, cargo: { containers: num(sp.containers), kg: num(sp.kg), cbm: num(sp.cbm) }, today: localDateString(new Date(), op.timeZone) })) : [];
  const estimate = rows[0] ? `from ${formatMoney(rows[0].sell, rows[0].currency)} (${rows[0].equipment})` : "";
  return (
    <main className="min-h-screen bg-surface px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <header>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Freight price calculator</h1>
          <p className="mt-1 text-sm text-muted">Instant estimate from {op.name}&apos;s current rates.</p>
        </header>
        <form method="get" className="grid gap-3 sm:grid-cols-3 sm:items-end">
          <Field label="How" htmlFor="c-m"><Select id="c-m" name="mode" defaultValue={mode ?? ""} required><option value="">Choose…</option>{SHIPMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
          <Field label="From" htmlFor="c-f"><Input id="c-f" name="from" defaultValue={sp.from} required placeholder="City or port" /></Field>
          <Field label="To" htmlFor="c-t"><Input id="c-t" name="to" defaultValue={sp.to} required placeholder="City or port" /></Field>
          <Field label="Containers" htmlFor="c-c" hint="Ocean, full container"><Input id="c-c" name="containers" inputMode="numeric" defaultValue={sp.containers} /></Field>
          <Field label="Weight (kg)" htmlFor="c-k"><Input id="c-k" name="kg" inputMode="decimal" defaultValue={sp.kg} /></Field>
          <Field label="Volume (CBM)" htmlFor="c-v"><Input id="c-v" name="cbm" inputMode="decimal" defaultValue={sp.cbm} /></Field>
          <div className="sm:col-span-3"><button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Calculate</button></div>
        </form>
        {asked && <EstimateTable rows={rows} />}
        {asked && (
          <section className="rounded-xl border border-line p-5">
            <h2 className="mb-3 font-semibold">Get an exact quote</h2>
            <LeadForm slug={slug} prefill={{ mode: mode!, origin: sp.from!, destination: sp.to!, weightKg: sp.kg ?? "", estimate }} />
          </section>
        )}
        <p className="text-center text-xs text-subtle">Powered by Harborline</p>
      </div>
    </main>
  );
}
