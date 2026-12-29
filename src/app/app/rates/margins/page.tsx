import { Percent } from "lucide-react";
import { ActionForm } from "@/components/app/action-form";
import { RatesTabs } from "@/components/app/rates-tabs";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { SHIPMENT_MODES } from "@/lib/shipment";
import { can, requireInternal } from "@/server/auth";
import { addMarginRuleAction, deleteMarginRuleAction } from "@/server/margin-rule-actions";
import { getTenantConfig } from "@/server/shared";

export const metadata = { title: "Margin rules" };

export default async function MarginRulesPage() {
  const auth = await requireInternal("booking.create");
  const { rules, carriers, config } = await withTenant(auth, async (tx) => ({
    rules: await tx.marginRule.findMany({ orderBy: { updatedAt: "desc" }, include: { carrier: { select: { name: true } } } }),
    carriers: await tx.carrier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    config: await getTenantConfig(tx),
  }));
  const manage = can(auth, "rates.manage");
  return (
    <>
      <PageHeader title="Margin rules" description={`Your markup for certain customers, carriers or lanes. Everything else uses the office markup or your default of ${config.defaultMarkupBp / 100}%.`} />
      <RatesTabs active="/app/rates/margins" />
      {manage && (
        <Card className="mb-6">
          <CardHeader title="Add a rule" description="Fill in only what it depends on. A customer rule beats a carrier rule, which beats a lane rule." />
          <CardBody>
            <ActionForm action={addMarginRuleAction} submitLabel="Add rule">
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Name" htmlFor="m-name" required><Input id="m-name" name="name" required maxLength={120} placeholder="Acme contract" /></Field>
                <Field label="Markup (%)" htmlFor="m-mk" required><Input id="m-mk" name="markup" inputMode="decimal" required placeholder="12.5" /></Field>
                <Field label="Customer" htmlFor="m-cust" hint="An email, or @acme.com for everyone there" className="sm:col-span-2"><Input id="m-cust" name="customer" maxLength={200} /></Field>
                <Field label="Carrier" htmlFor="m-car"><Select id="m-car" name="carrierId"><option value="">Any</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
                <Field label="Mode" htmlFor="m-mode"><Select id="m-mode" name="mode"><option value="">Any</option>{SHIPMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
                <Field label="From" htmlFor="m-from"><Input id="m-from" name="origin" maxLength={160} placeholder="Any" /></Field>
                <Field label="To" htmlFor="m-to"><Input id="m-to" name="destination" maxLength={160} placeholder="Any" /></Field>
                <Field label="Equipment" htmlFor="m-eq"><Input id="m-eq" name="equipment" maxLength={60} placeholder="Any" /></Field>
              </div>
            </ActionForm>
          </CardBody>
        </Card>
      )}
      <Card>
        {rules.length === 0 ? <EmptyState icon={Percent} title="No rules yet" description="Every price uses your default markup until you add one." /> : (
          <Table>
            <thead><tr><Th>Rule</Th><Th>Customer</Th><Th>Carrier</Th><Th>Lane</Th><Th className="text-right">Markup</Th>{manage && <Th />}</tr></thead>
            <tbody>
              {rules.map((r) => (
                <Tr key={r.id}>
                  <Td className="font-medium">{r.name}</Td>
                  <Td>{r.customer ?? <span className="text-muted">Any</span>}</Td>
                  <Td>{r.carrier?.name ?? <span className="text-muted">Any</span>}</Td>
                  <Td>{r.origin ?? "Any"} → {r.destination ?? "Any"}<span className="block text-xs text-muted">{[r.mode ? MODE_LABELS[r.mode as TransportMode] : null, r.equipment].filter(Boolean).join(", ")}</span></Td>
                  <Td className="text-right font-medium">{r.markupBp / 100}%</Td>
                  {manage && <Td><ActionForm action={deleteMarginRuleAction} reset={false} submitLabel="Delete" className="[&>button]:mt-0 [&>button]:h-8 [&>button]:px-2 [&>button]:text-xs"><input type="hidden" name="id" value={r.id} /></ActionForm></Td>}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
