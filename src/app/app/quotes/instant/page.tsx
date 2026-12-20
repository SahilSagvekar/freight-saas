import { Zap } from "lucide-react";
import Link from "next/link";
import { RatesTabs } from "@/components/app/rates-tabs";
import { LiveRatesPanel } from "@/components/app/live-rates-panel";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { MODE_LABELS } from "@/lib/domain";
import { marginBp, percentToBp } from "@/lib/freight-billing";
import { formatMoney } from "@/lib/money";
import { BASIS_UNIT, type RateBasis } from "@/lib/rates";
import { isShipmentMode, SHIPMENT_MODES } from "@/lib/shipment";
import { localDateString } from "@/lib/tz";
import { requirePermission } from "@/server/auth";
import { instantOptions, markupFor } from "@/server/pricing";

export const metadata = { title: "Instant quote" };

type SP = { mode?: string; from?: string; to?: string; equipment?: string; containers?: string; kg?: string; cbm?: string; pallets?: string; markup?: string; inquiry?: string };
const num = (v: string | undefined) => {
  const n = Number((v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export default async function InstantQuotePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const auth = await requirePermission("booking.create");
  const today = localDateString(new Date(), auth.tenant.timeZone);
  const mode = isShipmentMode(sp.mode) ? sp.mode : null;
  const cargo = { containers: num(sp.containers), kg: num(sp.kg), cbm: num(sp.cbm), pallets: num(sp.pallets) };
  const asked = Boolean(mode && sp.from && sp.to);
  const { defaultMarkup, options } = await withTenant(auth, async (tx) => {
    const defaultMarkup = await markupFor(tx, auth.office);
    const override = sp.markup !== undefined && sp.markup !== "" ? percentToBp(sp.markup) : null;
    const markupBp = override ?? defaultMarkup;
    const options = asked ? await instantOptions(tx, { mode: mode!, origin: sp.from!, destination: sp.to!, equipment: sp.equipment || undefined, cargo, markupBp, today }) : [];
    return { defaultMarkup, options: { markupBp, list: options } };
  });

  return (
    <>
      <PageHeader title="Instant quote" description="Pick a lane and cargo: every matching rate is priced with your markup. Choose one to start the quote." />
      <RatesTabs active="/app/quotes/instant" />
      <Card className="mb-4">
        <CardBody>
          <form method="get" className="grid gap-3 sm:grid-cols-4 sm:items-end">
            {sp.inquiry && <input type="hidden" name="inquiry" value={sp.inquiry} />}
            <Field label="Mode" htmlFor="i-mode" required><Select id="i-mode" name="mode" defaultValue={mode ?? ""} required><option value="">Choose…</option>{SHIPMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
            <Field label="From" htmlFor="i-from" required><Input id="i-from" name="from" defaultValue={sp.from ?? ""} required /></Field>
            <Field label="To" htmlFor="i-to" required><Input id="i-to" name="to" defaultValue={sp.to ?? ""} required /></Field>
            <Field label="Equipment" htmlFor="i-eq" hint="Optional, e.g. 40HC"><Input id="i-eq" name="equipment" defaultValue={sp.equipment ?? ""} /></Field>
            <Field label="Containers" htmlFor="i-cont"><Input id="i-cont" name="containers" inputMode="numeric" defaultValue={sp.containers ?? ""} /></Field>
            <Field label="Weight (kg)" htmlFor="i-kg"><Input id="i-kg" name="kg" inputMode="decimal" defaultValue={sp.kg ?? ""} /></Field>
            <Field label="Volume (CBM)" htmlFor="i-cbm"><Input id="i-cbm" name="cbm" inputMode="decimal" defaultValue={sp.cbm ?? ""} /></Field>
            <Field label="Pallets" htmlFor="i-pal"><Input id="i-pal" name="pallets" inputMode="numeric" defaultValue={sp.pallets ?? ""} /></Field>
            <Field label="Markup (%)" htmlFor="i-mk" hint={`Default ${defaultMarkup / 100}%${auth.office?.markupBp != null ? ` (${auth.office.name})` : ""}`}><Input id="i-mk" name="markup" inputMode="decimal" defaultValue={sp.markup ?? ""} placeholder={String(defaultMarkup / 100)} /></Field>
            <div className="sm:col-span-3"><button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Price it</button></div>
          </form>
        </CardBody>
      </Card>

      {asked && (
        <Card className="mb-4">
          <CardHeader title={`${options.list.length} option${options.list.length === 1 ? "" : "s"} from your rates`} description={`Sell prices at ${options.markupBp / 100}% markup. Cheapest cost first.`} />
          {options.list.length === 0 ? (
            <EmptyState icon={Zap} title="No rate fits" description="No valid rate on this lane, or the cargo is missing what a rate is charged on (containers, weight or volume). Ask carriers with a rate request." action={<ButtonLink href={`/app/rates/requests/new?${new URLSearchParams({ mode: mode!, from: sp.from!, to: sp.to!, ...(sp.equipment ? { equipment: sp.equipment } : {}), ...(sp.inquiry ? { inquiry: sp.inquiry } : {}) })}`} variant="secondary">Send a rate request</ButtonLink>} />
          ) : (
            <Table>
              <thead><tr><Th>Carrier</Th><Th>Equipment</Th><Th>Charged on</Th><Th>Transit</Th><Th className="text-right">Cost</Th><Th className="text-right">Sell</Th><Th className="text-right">Margin</Th><Th /></tr></thead>
              <tbody>
                {options.list.map((o, i) => {
                  const q = new URLSearchParams({ rate: o.rate.id, qty: String(o.quantity), markup: String(options.markupBp), ...(sp.inquiry ? { inquiry: sp.inquiry } : {}) });
                  return (
                    <Tr key={o.rate.id}>
                      <Td className="font-medium">{o.rate.carrier?.name ?? "No carrier"}{i === 0 && <Badge tone="ok" className="ml-2">Cheapest</Badge>}<span className="block text-xs font-normal text-muted">{o.rate.origin} → {o.rate.destination}</span></Td>
                      <Td>{o.rate.equipment}</Td>
                      <Td>{o.quantity} {BASIS_UNIT[o.rate.basis as RateBasis]}{o.minimumApplied && <span className="block text-xs text-muted">minimum applies</span>}</Td>
                      <Td>{o.rate.transitDays != null ? `${o.rate.transitDays} d` : "—"}</Td>
                      <Td className="text-right">{formatMoney(o.cost, o.rate.currency)}</Td>
                      <Td className="text-right font-semibold">{formatMoney(o.sell, o.rate.currency)}</Td>
                      <Td className="text-right text-sm">{formatMoney(o.margin, o.rate.currency)}<span className="block text-xs text-muted">{marginBp(o.sell, o.cost) / 100}%</span></Td>
                      <Td><Link href={`/app/quotes/new?${q}`} className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">Quote this</Link></Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      )}
      {asked && <LiveRatesPanel mode={mode!} origin={sp.from!} destination={sp.to!} equipment={sp.equipment} cargo={cargo} markupBp={options.markupBp} canSave={auth.permissions.has("rates.manage")} currency={auth.tenant.baseCurrency} inquiry={sp.inquiry} />}
    </>
  );
}
