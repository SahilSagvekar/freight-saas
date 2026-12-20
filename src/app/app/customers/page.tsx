import { Contact } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/app/action-form";
import { LinkActionForm } from "@/components/app/link-action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { adminDb, withTenant } from "@/db";
import { formatDateTime } from "@/lib/format";
import { can, requirePermission } from "@/server/auth";
import { appBaseUrl } from "@/server/base-url";
import { invitePortalUserAction, portalLinkAction, setPortalUserStatusAction } from "@/server/portal-actions";
import { PORTAL_USER_COLUMNS } from "@/server/portal";
import { getTenantConfig } from "@/server/shared";

export const metadata = { title: "Customer portal" };

const STATUS = { invited: { label: "Invited", tone: "warn" }, active: { label: "Active", tone: "ok" }, disabled: { label: "No access", tone: "neutral" } } as const;

export default async function CustomersPage() {
  const auth = await requirePermission("booking.create");
  const { users, config } = await withTenant(auth, async (tx) => ({ users: await tx.portalUser.findMany({ orderBy: [{ status: "asc" }, { name: "asc" }], select: PORTAL_USER_COLUMNS }), config: await getTenantConfig(tx) }));
  const slug = (await adminDb().tenant.findUniqueOrThrow({ where: { id: auth.tenantId }, select: { slug: true } })).slug;
  const url = `${await appBaseUrl()}/portal/${slug}`;
  return (
    <>
      <PageHeader title="Customer portal" description="Give customers a login to see their quotes, shipments and invoices, accept quotes and ask for new prices. They see only documents with their email address on them." />
      {!config.portalEnabled ? (
        <Alert tone="warning" className="mb-6">The portal is switched off. {can(auth, "settings.manage") ? <>Turn it on under <Link href="/app/settings#portal" className="font-medium underline">Settings → Customer portal</Link>.</> : "Ask an owner to turn it on in Settings."}</Alert>
      ) : (
        <Alert tone="info" className="mb-6">Portal address: <a href={url} className="font-medium underline">{url}</a>{config.portalShowPrices ? " · customers can see instant prices from your rates" : ""}</Alert>
      )}
      <Card className="mb-6">
        <CardHeader title="Invite a customer" description="Use the email they get quotes and invoices at." />
        <CardBody>
          <LinkActionForm action={invitePortalUserAction} submitLabel="Send invitation">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Name" htmlFor="pu-n"><Input id="pu-n" name="name" required maxLength={120} /></Field>
              <Field label="Email" htmlFor="pu-e"><Input id="pu-e" name="email" type="email" required maxLength={200} /></Field>
              <Field label="Company" htmlFor="pu-c"><Input id="pu-c" name="company" maxLength={160} /></Field>
            </div>
          </LinkActionForm>
        </CardBody>
      </Card>
      <Card>
        {users.length === 0 ? <EmptyState icon={Contact} title="No customers invited yet" /> : (
          <Table>
            <thead><tr><Th>Customer</Th><Th>Status</Th><Th>Last sign-in</Th><Th /></tr></thead>
            <tbody>
              {users.map((u) => {
                const s = STATUS[u.status as keyof typeof STATUS] ?? STATUS.invited;
                return (
                  <Tr key={u.id}>
                    <Td><span className="font-medium">{u.name}</span>{u.company && <span className="text-muted"> · {u.company}</span>}<span className="block text-xs text-muted">{u.email}</span></Td>
                    <Td><Badge tone={s.tone}>{s.label}</Badge></Td>
                    <Td className="text-sm text-muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "—"}</Td>
                    <Td>
                      <div className="flex flex-wrap items-start gap-3">
                        {u.status !== "disabled" && <LinkActionForm action={portalLinkAction} submitLabel={u.status === "active" ? "Password reset link" : "New invite link"} variant="secondary" className="[&>button]:mt-0"><input type="hidden" name="id" value={u.id} /></LinkActionForm>}
                        <ActionForm action={setPortalUserStatusAction} reset={false} submitLabel={u.status === "disabled" ? "Restore access" : "Remove access"} className="[&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs">
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="disable" value={u.status === "disabled" ? "0" : "1"} />
                        </ActionForm>
                      </div>
                    </Td>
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
