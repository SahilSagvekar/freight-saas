import { Building } from "lucide-react";
import { ActionForm } from "@/components/app/action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { requirePermission } from "@/server/auth";
import { assignMemberOfficeAction, saveOfficeAction, setOfficeActiveAction } from "@/server/office-actions";
import { getTenantConfig } from "@/server/shared";

export const metadata = { title: "Offices and agents" };

export default async function OfficesPage() {
  const auth = await requirePermission("team.manage");
  const data = await withTenant(auth, async (tx) => ({
    offices: await tx.office.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { memberships: true } } } }),
    members: await tx.membership.findMany({ where: { status: "active" }, include: { user: { select: { name: true, email: true } }, role: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    config: await getTenantConfig(tx),
  }));
  if (auth.officeId) return (<><PageHeader title="Offices and agents" /><Alert tone="info">You belong to {auth.office?.name}. Only head office manages offices.</Alert></>);
  const active = data.offices.filter((o) => o.active);
  return (
    <>
      <PageHeader title="Offices and agents" description="Branches and partner agents. People you put in an office see only that office's quotes, shipments, invoices and rate requests; people at head office see everything." />
      <Card className="mb-6">
        <CardHeader title="Add an office or agent" />
        <CardBody>
          <ActionForm action={saveOfficeAction} submitLabel="Add">
            <div className="grid gap-3 sm:grid-cols-6">
              <Field label="Name" htmlFor="of-n" className="sm:col-span-2"><Input id="of-n" name="name" required maxLength={120} placeholder="Dubai branch" /></Field>
              <Field label="Type" htmlFor="of-k"><Select id="of-k" name="kind"><option value="OFFICE">Our office</option><option value="AGENT">Partner agent</option></Select></Field>
              <Field label="Code" htmlFor="of-c"><Input id="of-c" name="code" maxLength={12} placeholder="DXB" /></Field>
              <Field label="Country" htmlFor="of-co"><Input id="of-co" name="country" maxLength={80} /></Field>
              <Field label="Markup (%)" htmlFor="of-m" hint={`Blank: ${data.config.defaultMarkupBp / 100}%`}><Input id="of-m" name="markup" inputMode="decimal" /></Field>
            </div>
          </ActionForm>
        </CardBody>
      </Card>

      <Card className="mb-6">
        {data.offices.length === 0 ? <EmptyState icon={Building} title="No offices yet" description="Everyone works at head office until you add one." /> : (
          <Table>
            <thead><tr><Th>Office</Th><Th>Type</Th><Th>Markup</Th><Th className="text-right">People</Th><Th /></tr></thead>
            <tbody>
              {data.offices.map((o) => (
                <Tr key={o.id} className={o.active ? undefined : "opacity-60"}>
                  <Td className="font-medium">{o.name}{o.code && <span className="ml-2 text-xs text-muted">{o.code}</span>}{o.country && <span className="block text-xs font-normal text-muted">{o.country}</span>}{!o.active && <Badge className="ml-2">Closed</Badge>}</Td>
                  <Td>{o.kind === "AGENT" ? "Partner agent" : "Office"}</Td>
                  <Td>
                    <ActionForm action={saveOfficeAction} reset={false} submitLabel="Save" className="flex items-center gap-2 [&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs">
                      <input type="hidden" name="id" value={o.id} />
                      <input type="hidden" name="name" value={o.name} />
                      <input type="hidden" name="kind" value={o.kind} />
                      <input type="hidden" name="code" value={o.code ?? ""} />
                      <input type="hidden" name="country" value={o.country ?? ""} />
                      <input type="hidden" name="email" value={o.email ?? ""} />
                      <Input name="markup" aria-label={`Markup for ${o.name}`} inputMode="decimal" defaultValue={o.markupBp == null ? "" : o.markupBp / 100} placeholder={String(data.config.defaultMarkupBp / 100)} className="h-8 w-20" />
                    </ActionForm>
                  </Td>
                  <Td className="text-right">{o._count.memberships}</Td>
                  <Td>
                    <ActionForm action={setOfficeActiveAction} reset={false} submitLabel={o.active ? "Close" : "Reopen"} className="[&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs">
                      <input type="hidden" name="id" value={o.id} />
                      <input type="hidden" name="active" value={o.active ? "0" : "1"} />
                    </ActionForm>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {active.length > 0 && (
        <Card>
          <CardHeader title="Who works where" />
          <Table>
            <thead><tr><Th>Person</Th><Th>Role</Th><Th>Office</Th></tr></thead>
            <tbody>
              {data.members.map((m) => (
                <Tr key={m.id}>
                  <Td>{m.user.name}<span className="block text-xs text-muted">{m.user.email}</span></Td>
                  <Td>{m.role.name}</Td>
                  <Td>
                    <ActionForm action={assignMemberOfficeAction} reset={false} submitLabel="Save" className="flex items-center gap-2 [&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs">
                      <input type="hidden" name="membershipId" value={m.id} />
                      <Select name="officeId" defaultValue={m.officeId ?? ""} aria-label={`Office for ${m.user.name}`} className="h-8 w-48">
                        <option value="">Head office (sees all)</option>
                        {data.offices.filter((o) => o.active || o.id === m.officeId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </Select>
                    </ActionForm>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </>
  );
}
