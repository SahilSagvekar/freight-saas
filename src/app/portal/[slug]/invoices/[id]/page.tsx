import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BillDocument } from "@/components/app/bill-document";
import { InvoiceStatusBadge } from "@/components/app/bill-status";
import { PortalShell } from "@/components/portal/portal-shell";
import { PrintButton } from "@/components/print-button";
import { withTenant } from "@/db";
import { formatDate } from "@/lib/format";
import { getPortalAuth, loadPortalOperator, portalInvoice } from "@/server/portal";
import { formatFreightInvoiceNo, getTenantConfig } from "@/server/shared";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoice", robots: { index: false } };

export default async function PortalInvoicePage({ params }: PageProps<"/portal/[slug]/invoices/[id]">) {
  const { slug, id } = await params;
  const op = await loadPortalOperator(slug);
  if (!op) notFound();
  const me = await getPortalAuth(op.id);
  if (!me) redirect(`/portal/${slug}/login`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withTenant(op.id, async (tx) => ({ inv: await portalInvoice(tx, me.email, id), config: await getTenantConfig(tx) }));
  if (!data.inv) notFound();
  const { inv, config } = data;
  return (
    <PortalShell slug={slug} operator={op.name} who={me.name}>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/portal/${slug}`} className="text-sm text-muted hover:text-ink">← Your account</Link>
        <span className="flex items-center gap-3"><InvoiceStatusBadge status={inv.status} /><PrintButton label="Print or save as PDF" /></span>
      </div>
      <BillDocument
        title="Invoice"
        number={formatFreightInvoiceNo(inv.invoiceNo)}
        sub={inv.reference ?? undefined}
        company={{ name: op.name, ...config.company }}
        doc={inv}
        meta={[["Invoice date", formatDate(inv.issuedOn)], ["Due", formatDate(inv.dueOn)]]}
        footer={[config.invoiceNote, config.documentTerms].filter(Boolean).join("\n\n") || undefined}
      />
    </PortalShell>
  );
}
