import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BillDocument } from "@/components/app/bill-document";
import { QuoteStatusBadge } from "@/components/app/bill-status";
import { RespondButtons } from "@/components/portal/portal-forms";
import { PortalShell } from "@/components/portal/portal-shell";
import { PrintButton } from "@/components/print-button";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { quoteTermsHash } from "@/lib/quote-code";
import { localDateString } from "@/lib/tz";
import { getPortalAuth, loadPortalOperator, portalQuote } from "@/server/portal";
import { formatQuoteNo, getTenantConfig } from "@/server/shared";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Quote", robots: { index: false } };

export default async function PortalQuotePage({ params }: PageProps<"/portal/[slug]/quotes/[id]">) {
  const { slug, id } = await params;
  const op = await loadPortalOperator(slug);
  if (!op) notFound();
  const me = await getPortalAuth(op.id);
  if (!me) redirect(`/portal/${slug}/login`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withTenant(op.id, async (tx) => ({ q: await portalQuote(tx, me.email, id), config: await getTenantConfig(tx) }));
  if (!data.q) notFound();
  const { q, config } = data;
  const expired = Boolean(q.validUntil && q.validUntil.toISOString().slice(0, 10) < localDateString(new Date(), op.timeZone));
  return (
    <PortalShell slug={slug} operator={op.name} who={me.name}>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/portal/${slug}`} className="text-sm text-muted hover:text-ink">← Your account</Link>
        <span className="flex items-center gap-3"><QuoteStatusBadge status={q.status} /><PrintButton label="Print or save as PDF" /></span>
      </div>
      {q.status === "SENT" && (
        <div className="no-print mb-6">
          {expired ? <Alert tone="warning">This quote has expired. Ask us for a fresh price from your account page.</Alert> : <RespondButtons slug={slug} quoteId={q.id} terms={quoteTermsHash(q)} />}
        </div>
      )}
      {q.status === "ACCEPTED" && q.shipmentId && <div className="no-print mb-6"><ButtonLink href={`/portal/${slug}/shipments/${q.shipmentId}`}>Booking details and documents</ButtonLink></div>}
      <BillDocument
        title="Quote"
        number={formatQuoteNo(q.quoteNo)}
        sub={`${q.origin} → ${q.destination}`}
        company={{ name: op.name, ...config.company }}
        doc={q}
        meta={[["Date", formatDate(q.createdAt)], ...(q.validUntil ? [["Valid until", formatDate(q.validUntil)] as [string, string]] : []), ["Mode", MODE_LABELS[q.mode as TransportMode] ?? q.mode]]}
        footer={config.documentTerms || undefined}
      />
    </PortalShell>
  );
}
