import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EstimateTable } from "@/components/portal/estimate-table";
import { BookPriceForm, RequestQuoteForm } from "@/components/portal/portal-forms";
import { PortalShell } from "@/components/portal/portal-shell";
import { QuoteStatusBadge, InvoiceStatusBadge } from "@/components/app/bill-status";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { isOverdue } from "@/lib/freight-billing";
import { formatMoney } from "@/lib/money";
import { isShipmentMode, SHIPMENT_MODES, SHIPMENT_STATUS_LABELS, type ShipmentStatus } from "@/lib/shipment";
import { trackingCode } from "@/lib/tracking-code";
import { localDateString } from "@/lib/tz";
import { getPortalAuth, loadPortalOperator, portalInvoices, portalQuotes, portalShipments } from "@/server/portal";
import { customerEstimates } from "@/server/pricing";
import { formatFreightInvoiceNo, formatQuoteNo, formatShipmentNo } from "@/server/shared";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your account", robots: { index: false } };

type SP = { mode?: string; from?: string; to?: string; containers?: string; kg?: string; cbm?: string };
const num = (v?: string) => (v && Number(v) > 0 ? Number(v) : undefined);

export default async function PortalHome({ params, searchParams }: PageProps<"/portal/[slug]"> & { searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const op = await loadPortalOperator(slug);
  if (!op) notFound();
  const me = await getPortalAuth(op.id);
  if (!me) redirect(`/portal/${slug}/login`);
  const today = localDateString(new Date(), op.timeZone);
  const priceMode = isShipmentMode(sp.mode) ? sp.mode : null;
  const data = await withTenant(op.id, async (tx) => ({
    quotes: await portalQuotes(tx, me.email),
    shipments: await portalShipments(tx, me.email),
    invoices: await portalInvoices(tx, me.email),
    estimates: op.showPrices && priceMode && sp.from && sp.to ? await customerEstimates(tx, { mode: priceMode, origin: sp.from, destination: sp.to, cargo: { containers: num(sp.containers), kg: num(sp.kg), cbm: num(sp.cbm) }, today, customerEmail: me.email }) : null,
  }));
  const open = data.invoices.filter((i) => i.status === "UNPAID");

  return (
    <PortalShell slug={slug} operator={op.name} who={me.company ? `${me.name}, ${me.company}` : me.name}>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Hello, {me.name.split(" ")[0]}</h1>
      <p className="mb-6 text-sm text-muted">{data.shipments.filter((s) => s.status !== "DELIVERED").length} shipments on the way · {data.quotes.filter((q) => q.status === "SENT").length} quotes waiting for you · {open.length} unpaid invoices</p>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Quotes" />
          {data.quotes.length === 0 ? <CardBody className="text-sm text-muted">No quotes yet.</CardBody> : (
            <ul className="divide-y divide-line">
              {data.quotes.map((q) => (
                <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <Link href={`/portal/${slug}/quotes/${q.id}`} className="font-medium text-brand-700 hover:underline">{formatQuoteNo(q.quoteNo)} · {q.origin} → {q.destination}</Link>
                  <span className="flex items-center gap-3">{q.validUntil && q.status === "SENT" && <span className="text-muted">valid to {formatDate(q.validUntil)}</span>}<QuoteStatusBadge status={q.status} /><span className="font-semibold">{formatMoney(q.total, q.currency)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Shipments" />
          {data.shipments.length === 0 ? <CardBody className="text-sm text-muted">No shipments yet.</CardBody> : (
            <ul className="divide-y divide-line">
              {data.shipments.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span><Link href={`/portal/${slug}/shipments/${s.id}`} className="font-medium text-brand-700 hover:underline">{formatShipmentNo(s.shipmentNo)}</Link> · {s.origin} → {s.destination}<span className="block text-xs text-muted">{MODE_LABELS[s.mode as TransportMode]}{s.eta ? ` · ETA ${formatDate(s.eta)}` : ""}{s.events[0]?.location ? ` · last seen ${s.events[0].location}` : ""}</span></span>
                  <span className="flex items-center gap-3"><Badge tone={s.status === "DELIVERED" ? "ok" : "brand"}>{SHIPMENT_STATUS_LABELS[s.status as ShipmentStatus] ?? s.status}</Badge><Link href={`/track/${trackingCode(s.id)}`} className="text-brand-700 hover:underline">Track</Link></span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Invoices" />
          {data.invoices.length === 0 ? <CardBody className="text-sm text-muted">No invoices yet.</CardBody> : (
            <ul className="divide-y divide-line">
              {data.invoices.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <Link href={`/portal/${slug}/invoices/${i.id}`} className="font-medium text-brand-700 hover:underline">{formatFreightInvoiceNo(i.invoiceNo)}{i.reference ? ` · ${i.reference}` : ""}</Link>
                  <span className="flex items-center gap-3"><span className="text-muted">due {formatDate(i.dueOn)}</span><InvoiceStatusBadge status={i.status} overdue={isOverdue(i.status, i.dueOn.toISOString().slice(0, 10), today)} /><span className="font-semibold">{formatMoney(i.total, i.currency)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {op.showPrices && (
          <Card>
            <CardHeader title="Check a price" description="Instant estimates from our current rates." />
            <CardBody className="space-y-4">
              <form method="get" className="grid gap-3 sm:grid-cols-6 sm:items-end">
                <Field label="Mode" htmlFor="pe-m"><Select id="pe-m" name="mode" defaultValue={priceMode ?? ""} required><option value="">Choose…</option>{SHIPMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
                <Field label="From" htmlFor="pe-f"><Input id="pe-f" name="from" defaultValue={sp.from} required /></Field>
                <Field label="To" htmlFor="pe-t"><Input id="pe-t" name="to" defaultValue={sp.to} required /></Field>
                <Field label="Containers" htmlFor="pe-c"><Input id="pe-c" name="containers" inputMode="numeric" defaultValue={sp.containers} /></Field>
                <Field label="Weight kg" htmlFor="pe-k"><Input id="pe-k" name="kg" inputMode="decimal" defaultValue={sp.kg} /></Field>
                <Field label="Volume CBM" htmlFor="pe-v"><Input id="pe-v" name="cbm" inputMode="decimal" defaultValue={sp.cbm} /></Field>
                <div className="sm:col-span-6"><button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Get prices</button></div>
              </form>
              {data.estimates && <EstimateTable rows={data.estimates} />}
              {data.estimates && data.estimates.length > 0 && <BookPriceForm slug={slug} options={data.estimates.map((e, i) => ({ rateId: e.rateId, label: `${i === 0 ? "Best price" : `Option ${i + 1}`}: ${formatMoney(e.sell, e.currency)} (${e.equipment})` }))} search={{ mode: priceMode!, origin: sp.from!, destination: sp.to!, containers: sp.containers ?? "", weightKg: sp.kg ?? "", volumeCbm: sp.cbm ?? "" }} />}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader title="Ask for a quote" description="We'll reply with a firm price." />
          <CardBody><RequestQuoteForm slug={slug} prefill={{ mode: priceMode ?? undefined, origin: sp.from, destination: sp.to, weightKg: sp.kg }} /></CardBody>
        </Card>
      </div>
    </PortalShell>
  );
}
