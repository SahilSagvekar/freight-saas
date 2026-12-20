import { BadgeCheck, CircleDollarSign, FileText, Trophy } from "lucide-react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader, StatCard } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { addDays } from "@/lib/freight-billing";
import { formatMoney } from "@/lib/money";
import { localDateString } from "@/lib/tz";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth";
import { freightAnalytics, type Money } from "@/server/analytics";

export const metadata = { title: "Analytics" };

const PERIODS = { "30": "30 days", "90": "90 days", "365": "12 months" } as const;
const money = (m: Money) => {
  const entries = Object.entries(m).filter(([, v]) => v !== 0);
  return entries.length ? entries.map(([c, v]) => formatMoney(v, c)).join(" + ") : "—";
};
const pct = (bp: number | null) => (bp === null ? "—" : `${Math.round(bp / 10) / 10}%`);

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const auth = await requirePermission("invoice.view");
  const { days: raw } = await searchParams;
  const days = raw && raw in PERIODS ? raw : "90";
  const today = localDateString(new Date(), auth.tenant.timeZone);
  const from = new Date(`${addDays(today, -Number(days) + 1)}T00:00:00.000Z`);
  const to = new Date(`${addDays(today, 1)}T00:00:00.000Z`);
  const a = await withTenant(auth, (tx) => freightAnalytics(tx, { from, to }));
  const maxMonth = Math.max(1, ...a.months.map((m) => m.created));
  const pill = "rounded-full px-3 py-1.5 text-sm font-medium";

  return (
    <>
      <PageHeader title="Analytics" description={`Quotes, lanes, customers and people${auth.office ? ` for ${auth.office.name}` : ""}. Money is shown per currency, never converted.`} />
      <nav className="mb-5 flex gap-2" aria-label="Period">
        {Object.entries(PERIODS).map(([k, label]) => <Link key={k} href={`/app/analytics?days=${k}`} aria-current={days === k ? "page" : undefined} className={cn(pill, days === k ? "bg-brand-600 text-white" : "bg-line/70 text-muted hover:text-ink")}>{label}</Link>)}
      </nav>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={FileText} label="Quotes" value={String(a.funnel.created)} hint={`${a.funnel.sent} sent · ${a.funnel.open} waiting`} />
        <StatCard icon={Trophy} label="Win rate" value={pct(a.funnel.winRateBp)} hint={`${a.funnel.accepted} won · ${a.funnel.rejected} lost`} tone="ok" />
        <StatCard icon={CircleDollarSign} label="Won value" value={money(a.funnel.acceptedValue)} hint="Before tax" />
        <StatCard icon={BadgeCheck} label="Won margin" value={money(a.funnel.acceptedMargin)} hint="On quotes with costs" tone="ok" />
      </div>

      {a.months.length > 1 && (
        <Card className="mb-6">
          <CardHeader title="Quotes by month" description="Bar: created. Dark part: won." />
          <CardBody>
            <div className="flex h-40 items-end gap-2">
              {a.months.map((m) => (
                <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${m.month}: ${m.created} created, ${m.accepted} won`}>
                  <div className="relative w-full rounded-t bg-brand-100" style={{ height: `${(m.created / maxMonth) * 100}%` }}>
                    <div className="absolute inset-x-0 bottom-0 rounded-t bg-brand-600" style={{ height: `${m.created ? (m.accepted / m.created) * 100 : 0}%` }} />
                  </div>
                  <span className="text-[10px] text-muted">{m.month.slice(5)}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Lanes" description="Where you win, and what it earns." />
          <Table>
            <thead><tr><Th>Lane</Th><Th className="text-right">Quotes</Th><Th className="text-right">Win</Th><Th className="text-right">Won value</Th><Th className="text-right">Margin</Th></tr></thead>
            <tbody>{a.lanes.length === 0 ? <Tr><Td colSpan={5} className="text-muted">No quotes in this period.</Td></Tr> : a.lanes.map((l) => (
              <Tr key={`${l.mode}${l.lane}`}><Td>{l.lane}<span className="block text-xs text-muted">{MODE_LABELS[l.mode as TransportMode] ?? l.mode}</span></Td><Td className="text-right">{l.quotes}</Td><Td className="text-right">{pct(l.winRateBp)}</Td><Td className="text-right">{money(l.value)}</Td><Td className="text-right">{money(l.margin)}</Td></Tr>
            ))}</tbody>
          </Table>
        </Card>

        <Card>
          <CardHeader title="Customers" description="By invoices issued in the period." />
          <Table>
            <thead><tr><Th>Customer</Th><Th className="text-right">Invoiced</Th><Th className="text-right">Unpaid</Th><Th className="text-right">Margin</Th></tr></thead>
            <tbody>{a.customers.length === 0 ? <Tr><Td colSpan={4} className="text-muted">No invoices in this period.</Td></Tr> : a.customers.map((c) => (
              <Tr key={c.customer}><Td>{c.customer}<span className="block text-xs text-muted">{c.invoices} invoice{c.invoices === 1 ? "" : "s"}</span></Td><Td className="text-right">{money(c.invoiced)}</Td><Td className="text-right">{money(c.outstanding)}</Td><Td className="text-right">{money(c.margin)}</Td></Tr>
            ))}</tbody>
          </Table>
        </Card>

        <Card>
          <CardHeader title="People" description="Quotes each person created." />
          <Table>
            <thead><tr><Th>Who</Th><Th className="text-right">Quotes</Th><Th className="text-right">Won</Th><Th className="text-right">Win rate</Th><Th className="text-right">Won value</Th></tr></thead>
            <tbody>{a.people.length === 0 ? <Tr><Td colSpan={5} className="text-muted">No quotes in this period.</Td></Tr> : a.people.map((p) => (
              <Tr key={p.userId ?? "-"}><Td>{p.name}</Td><Td className="text-right">{p.quotes}</Td><Td className="text-right">{p.accepted}</Td><Td className="text-right">{pct(p.winRateBp)}</Td><Td className="text-right">{money(p.value)}</Td></Tr>
            ))}</tbody>
          </Table>
        </Card>

        <Card>
          <CardHeader title="Offices and agents" description={`Shipments created: ${a.shipments.created} (${Object.entries(a.shipments.byMode).map(([m, n]) => `${n} ${MODE_LABELS[m as TransportMode]?.toLowerCase() ?? m}`).join(", ") || "none"}), ${a.shipments.delivered} delivered.`} />
          <Table>
            <thead><tr><Th>Office</Th><Th className="text-right">Quotes</Th><Th className="text-right">Won</Th><Th className="text-right">Won value</Th><Th className="text-right">Invoiced</Th></tr></thead>
            <tbody>{a.offices.length === 0 ? <Tr><Td colSpan={5} className="text-muted">Nothing in this period.</Td></Tr> : a.offices.map((o) => (
              <Tr key={o.officeId ?? "-"}><Td>{o.name}</Td><Td className="text-right">{o.quotes}</Td><Td className="text-right">{o.accepted}</Td><Td className="text-right">{money(o.value)}</Td><Td className="text-right">{money(o.invoiced)}</Td></Tr>
            ))}</tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
