import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BillDocument } from "@/components/app/bill-document";
import { PrintButton } from "@/components/print-button";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody } from "@/components/ui/card";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { quoteTermsHash } from "@/lib/quote-code";
import { localDateString } from "@/lib/tz";
import { getAuth } from "@/server/auth";
import { quoteLinkOwner } from "@/server/quote-link";
import { formatQuoteNo, getTenantConfig } from "@/server/shared";
import { AnswerForm } from "./answer-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your quote", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A customer's quote, opened from the emailed link. No login: the signed code allows this one quote and nothing else. */
export default async function QuoteLinkPage({ params }: PageProps<"/q/[code]">) {
  const { code } = await params;
  const owner = await quoteLinkOwner(code);
  if (!owner) notFound();
  const staff = (await getAuth())?.tenantId === owner.tenantId;
  const data = await withTenant(owner.tenantId, async (tx) => {
    // First opening only, and not when it is your own team looking.
    if (!staff) await tx.quote.updateMany({ where: { id: owner.quoteId, status: "SENT", viewedAt: null }, data: { viewedAt: new Date() } });
    return { q: await tx.quote.findUnique({ where: { id: owner.quoteId } }), config: await getTenantConfig(tx) };
  });
  if (!data.q) notFound();
  const { q, config } = data;
  const contact = [config.company.email, config.company.phone].filter(Boolean).join(" · ");
  const expired = Boolean(q.validUntil && q.validUntil.toISOString().slice(0, 10) < localDateString(new Date(), owner.timeZone));

  return (
    <main className="min-h-screen bg-canvas px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className="no-print flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-semibold text-ink">{owner.name}</p>{contact && <p className="text-sm text-muted">{contact}</p>}</div>
          {q.status !== "DRAFT" && <PrintButton label="Print or save as PDF" />}
        </header>
        {q.status === "DRAFT" ? (
          <Alert tone="info">This quote is being updated. {owner.name} will send you the new version.</Alert>
        ) : (
          <>
            <div className="no-print">
              {q.status === "ACCEPTED" ? <Alert tone="success">{q.answeredBy ? `Accepted by ${q.answeredBy}` : "Accepted"}{q.answeredAt ? ` on ${formatDate(q.answeredAt)}` : ""}. {owner.name} will be in touch to arrange the shipment.</Alert>
                : q.status === "REJECTED" ? <Alert tone="info">This quote was declined. Need a different price? Contact {owner.name}.</Alert>
                : expired ? <Alert tone="warning">This quote has expired. Contact {owner.name} for a fresh price.</Alert>
                : !owner.open ? <Alert tone="info">To accept this quote, please contact {owner.name}.</Alert>
                : <Card><CardBody><AnswerForm code={code} terms={quoteTermsHash(q)} total={formatMoney(q.total, q.currency)} /></CardBody></Card>}
            </div>
            <BillDocument
              title="Quote"
              number={formatQuoteNo(q.quoteNo)}
              sub={`${q.origin} → ${q.destination}`}
              company={{ name: owner.name, ...config.company }}
              doc={q}
              meta={[["Date", formatDate(q.sentAt ?? q.createdAt)], ...(q.validUntil ? [["Valid until", formatDate(q.validUntil)] as [string, string]] : []), ["Mode", MODE_LABELS[q.mode as TransportMode] ?? q.mode]]}
              footer={config.documentTerms || undefined}
            />
          </>
        )}
        <p className="no-print text-center text-xs text-subtle">Powered by Harborline</p>
      </div>
    </main>
  );
}
