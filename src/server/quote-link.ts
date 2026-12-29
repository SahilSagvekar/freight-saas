import { adminDb, withTenant } from "@/db";
import { billingAccess, type BillingStatus } from "@/lib/billing";
import { formatMoney } from "@/lib/money";
import { readQuoteCode } from "@/lib/quote-code";
import { tellStaff } from "./staff-notice";
import { formatQuoteNo, formatShipmentNo } from "./shared";

/** The workspace behind a genuine quote link, or null. The tenant always comes from the signed code, never the request. */
export async function quoteLinkOwner(code: string) {
  const id = readQuoteCode(code);
  if (!id) return null;
  const q = await adminDb().quote.findUnique({ where: { id }, select: { tenantId: true, tenant: { select: { name: true, status: true, timeZone: true, billingStatus: true, trialEndsAt: true, currentPeriodEnd: true, pastDueSince: true } } } });
  if (!q || q.tenant.status !== "active") return null;
  const t = q.tenant;
  const open = billingAccess({ status: t.billingStatus as BillingStatus, trialEndsAt: t.trialEndsAt, currentPeriodEnd: t.currentPeriodEnd, pastDueSince: t.pastDueSince }).level === "full";
  return { quoteId: id, tenantId: q.tenantId, name: t.name, timeZone: t.timeZone, open };
}

/** Emails staff the customer's answer. Used by the link and the portal. */
export async function announceAnswer(tenantId: string, quoteId: string): Promise<void> {
  const d = await withTenant(tenantId, async (tx) => {
    const q = await tx.quote.findUnique({ where: { id: quoteId } });
    const s = q?.shipmentId ? await tx.shipment.findUnique({ where: { id: q.shipmentId }, select: { shipmentNo: true } }) : null;
    return { q, s };
  }).catch(() => null);
  if (!d?.q) return;
  const { q, s } = d;
  const accepted = q.status === "ACCEPTED";
  await tellStaff(
    tenantId,
    `Quote ${formatQuoteNo(q.quoteNo)} ${accepted ? "accepted" : "declined"} by ${q.customerCompany || q.customerName}`,
    [
      `${q.answeredBy ?? q.customerName} ${accepted ? "accepted" : "declined"} ${formatQuoteNo(q.quoteNo)}: ${q.origin} → ${q.destination}, ${formatMoney(q.total, q.currency)}.`,
      ...(accepted && s ? [`Shipment ${formatShipmentNo(s.shipmentNo)} was created. Check its details and book it.`] : []),
      ...(q.declineReason ? [`Reason: ${q.declineReason}`] : []),
    ],
    `/app/quotes/${q.id}`,
    q.createdBy,
  );
}
