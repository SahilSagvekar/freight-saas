import { Plus, Tags, Upload } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/app/action-form";
import { RatesTabs } from "@/components/app/rates-tabs";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { BASIS_LABELS, chargesOf, daysLeft, SOURCE_LABELS, validOn, type RateBasis, type RateSource } from "@/lib/rates";
import { SHIPMENT_MODES } from "@/lib/shipment";
import { localDateString } from "@/lib/tz";
import { can, requirePermission } from "@/server/auth";
import { archiveRateAction } from "@/server/rate-actions";
import { expiringRates, listCarriers, searchRates } from "@/server/rates";

export const metadata = { title: "Rates" };

type SP = { mode?: string; from?: string; to?: string; equipment?: string; carrier?: string; expired?: string; archived?: string };

export default async function RatesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const auth = await requirePermission("booking.create");
  const today = localDateString(new Date(), auth.tenant.timeZone);
  const { rows, carriers, expiring } = await withTenant(auth, async (tx) => ({
    rows: await searchRates(tx, { mode: sp.mode, origin: sp.from, destination: sp.to, equipment: sp.equipment, carrierId: sp.carrier, on: today, includeExpired: sp.expired === "1", includeArchived: sp.archived === "1" }),
    carriers: await listCarriers(tx),
    expiring: await expiringRates(tx, today, 7),
  }));
  const manage = can(auth, "rates.manage");
  return (
    <>
      <PageHeader
        title="Rates"
        description="Your buy rates by lane. Search a lane to compare carriers side by side."
        actions={manage && (<>
          <ButtonLink href="/app/rates/sheets" variant="secondary"><Upload className="size-4" aria-hidden />Upload rate sheet</ButtonLink>
          <ButtonLink href="/app/rates/new"><Plus className="size-4" aria-hidden />Add rate</ButtonLink>
        </>)}
      />
      <RatesTabs active="/app/rates" />
      {expiring.length > 0 && (
        <Alert tone="warning" className="mb-4">
          {expiring.length} rate{expiring.length === 1 ? "" : "s"} run out in the next 7 days: {expiring.slice(0, 4).map((r) => `${r.carrier?.name ?? "No carrier"} ${r.origin} → ${r.destination} (${r.equipment})`).join(", ")}{expiring.length > 4 ? "…" : ""}
        </Alert>
      )}
      <Card className="mb-4">
        <CardBody>
          <form className="grid gap-3 sm:grid-cols-6 sm:items-end" method="get">
            <Field label="Mode" htmlFor="s-mode"><Select id="s-mode" name="mode" defaultValue={sp.mode ?? ""}><option value="">Any</option>{SHIPMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
            <Field label="From" htmlFor="s-from"><Input id="s-from" name="from" defaultValue={sp.from ?? ""} /></Field>
            <Field label="To" htmlFor="s-to"><Input id="s-to" name="to" defaultValue={sp.to ?? ""} /></Field>
            <Field label="Equipment" htmlFor="s-eq"><Input id="s-eq" name="equipment" defaultValue={sp.equipment ?? ""} placeholder="40HC" /></Field>
            <Field label="Carrier" htmlFor="s-car"><Select id="s-car" name="carrier" defaultValue={sp.carrier ?? ""}><option value="">Any</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <div className="flex flex-col gap-2">
              <Checkbox name="expired" value="1" label="Include expired" defaultChecked={sp.expired === "1"} />
              <Checkbox name="archived" value="1" label="Include archived" defaultChecked={sp.archived === "1"} />
            </div>
            <div className="sm:col-span-6 flex gap-2"><button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Search</button><Link href="/app/rates" className="px-3 py-2 text-sm text-muted hover:text-ink">Clear</Link></div>
          </form>
        </CardBody>
      </Card>
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={Tags} title="No rates found" description={manage ? "Add your carriers' prices by hand, upload their rate sheets, or ask several carriers at once with a rate request." : "Ask someone who manages pricing to add rates."} action={manage ? <ButtonLink href="/app/rates/new">Add a rate</ButtonLink> : undefined} />
        ) : (
          <Table>
            <thead><tr><Th>Lane</Th><Th>Carrier</Th><Th>Equipment</Th><Th className="text-right">Rate</Th><Th className="text-right">Surcharges</Th><Th>Transit</Th><Th>Valid</Th><Th>Source</Th>{manage && <Th />}</tr></thead>
            <tbody>
              {rows.map((r) => {
                const charges = chargesOf(r.charges);
                const left = daysLeft(r, today);
                const live = validOn(r, today);
                return (
                  <Tr key={r.id} className={!r.active || !live ? "opacity-60" : undefined}>
                    <Td><Link className="font-medium text-brand-700 hover:underline" href={manage ? `/app/rates/${r.id}` : `/app/quotes/instant?mode=${r.mode}&from=${encodeURIComponent(r.origin)}&to=${encodeURIComponent(r.destination)}`}>{r.origin} → {r.destination}</Link><span className="block text-xs text-muted">{MODE_LABELS[r.mode as TransportMode]}</span></Td>
                    <Td>{r.carrier?.name ?? <span className="text-muted">—</span>}</Td>
                    <Td>{r.equipment}</Td>
                    <Td className="text-right font-medium">{formatMoney(r.buyAmount, r.currency)}<span className="block text-xs font-normal text-muted">{BASIS_LABELS[r.basis as RateBasis]}{r.minAmount ? `, min ${formatMoney(r.minAmount, r.currency)}` : ""}</span></Td>
                    <Td className="text-right">{charges.length ? <span title={charges.map((c) => `${c.name}: ${formatMoney(c.amount, r.currency)}${c.per === "SHIPMENT" ? " per shipment" : ""}`).join("\n")}>{charges.length} item{charges.length === 1 ? "" : "s"}</span> : <span className="text-muted">—</span>}</Td>
                    <Td>{r.transitDays != null ? `${r.transitDays} d` : "—"}</Td>
                    <Td className="text-sm">{!r.active ? <Badge>Archived</Badge> : !live ? <Badge tone="danger">Expired</Badge> : r.validTo ? <span className={left !== null && left <= 7 ? "font-medium text-warn-700" : undefined}>to {formatDate(r.validTo)}</span> : <span className="text-muted">Open</span>}</Td>
                    <Td className="text-xs text-muted">{SOURCE_LABELS[r.source as RateSource] ?? r.source}</Td>
                    {manage && (
                      <Td>
                        <ActionForm action={archiveRateAction} reset={false} submitLabel={r.active ? "Archive" : "Restore"} className="[&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs">
                          <input type="hidden" name="id" value={r.id} />
                          {!r.active && <input type="hidden" name="restore" value="1" />}
                        </ActionForm>
                      </Td>
                    )}
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
