import { Truck } from "lucide-react";
import { ActionForm } from "@/components/app/action-form";
import { RatesTabs } from "@/components/app/rates-tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { CARRIER_KIND_LABELS, CARRIER_KINDS, type CarrierKind } from "@/lib/rates";
import { SHIPMENT_MODES } from "@/lib/shipment";
import { can, requirePermission } from "@/server/auth";
import { saveCarrierAction, setCarrierActiveAction } from "@/server/rate-actions";

export const metadata = { title: "Carriers" };

export default async function CarriersPage() {
  const auth = await requirePermission("booking.create");
  const rows = await withTenant(auth, (tx) => tx.carrier.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { rates: { where: { active: true } } } } } }));
  const manage = can(auth, "rates.manage");
  return (
    <>
      <PageHeader title="Carriers and agents" description="Who you buy from. Their email is used for rate requests." />
      <RatesTabs active="/app/rates/carriers" />
      {manage && (
        <Card className="mb-6">
          <CardHeader title="Add a carrier, agent or trucker" />
          <CardBody>
            <ActionForm action={saveCarrierAction} submitLabel="Add">
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Name" htmlFor="c-name" required><Input id="c-name" name="name" maxLength={120} required /></Field>
                <Field label="Type" htmlFor="c-kind"><Select id="c-kind" name="kind">{CARRIER_KINDS.map((k) => <option key={k} value={k}>{CARRIER_KIND_LABELS[k]}</option>)}</Select></Field>
                <Field label="Mode" htmlFor="c-mode"><Select id="c-mode" name="mode"><option value="">Any</option>{SHIPMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
                <Field label="Code" htmlFor="c-code" hint="SCAC, IATA or your own"><Input id="c-code" name="code" maxLength={20} /></Field>
                <Field label="Pricing email" htmlFor="c-email" hint="Rate requests go here"><Input id="c-email" name="email" type="email" maxLength={200} /></Field>
                <Field label="Contact" htmlFor="c-contact"><Input id="c-contact" name="contactName" maxLength={120} /></Field>
                <Field label="Phone" htmlFor="c-phone"><Input id="c-phone" name="phone" maxLength={60} /></Field>
              </div>
            </ActionForm>
          </CardBody>
        </Card>
      )}
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={Truck} title="No carriers yet" description="Add the shipping lines, airlines, truckers and agents you buy from." />
        ) : (
          <Table>
            <thead><tr><Th>Name</Th><Th>Type</Th><Th>Mode</Th><Th>Pricing email</Th><Th className="text-right">Live rates</Th>{manage && <Th />}</tr></thead>
            <tbody>
              {rows.map((c) => (
                <Tr key={c.id} className={c.active ? undefined : "opacity-60"}>
                  <Td className="font-medium">{c.name}{c.code && <span className="ml-2 text-xs text-muted">{c.code}</span>}{!c.active && <Badge className="ml-2">Hidden</Badge>}</Td>
                  <Td>{CARRIER_KIND_LABELS[c.kind as CarrierKind] ?? c.kind}</Td>
                  <Td>{c.mode ? MODE_LABELS[c.mode as TransportMode] : "Any"}</Td>
                  <Td>{c.email ?? <span className="text-muted">—</span>}</Td>
                  <Td className="text-right">{c._count.rates}</Td>
                  {manage && (
                    <Td>
                      <ActionForm action={setCarrierActiveAction} reset={false} submitLabel={c.active ? "Hide" : "Restore"} className="[&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs">
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="active" value={c.active ? "0" : "1"} />
                      </ActionForm>
                    </Td>
                  )}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
