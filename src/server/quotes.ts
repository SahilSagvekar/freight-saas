import { lockRow, type Tx } from "@/db";
import { Prisma } from "@/generated/prisma/client";
import { belowMinimumMargin, canMoveQuote, computeTotals, linesOf, marginBp, storedLines, QUOTE_STATUS_LABELS, QUOTE_STATUSES, type QuoteStatus } from "@/lib/freight-billing";
import { quoteTermsHash } from "@/lib/quote-code";
import type { QuoteInput } from "@/lib/schemas";
import { parseDay, type ShipmentMode } from "@/lib/shipment";
import { audit, getTenantConfig, nextNumber } from "./shared";
import { createShipment } from "./shipments";

/** hideCosts: this person may not learn the buy price, so messages about margin stay vague. */
type Ctx = { tenantId: string; actorId: string | null; hideCosts?: boolean };
const blank = (v: string | null | undefined) => (v && v.trim() !== "" ? v.trim() : null);

function quoteData(input: QuoteInput) {
  const t = computeTotals(input.lines, input.taxBp);
  return {
    customerName: input.customerName,
    customerCompany: blank(input.customerCompany),
    customerEmail: blank(input.customerEmail)?.toLowerCase() ?? null,
    customerAddress: blank(input.customerAddress),
    mode: input.mode,
    origin: input.origin,
    destination: input.destination,
    validUntil: parseDay(input.validUntil),
    currency: input.currency,
    taxBp: input.taxBp,
    lines: storedLines(t) satisfies Prisma.InputJsonValue,
    costTotal: t.cost,
    subtotal: t.subtotal,
    taxTotal: t.tax,
    total: t.total,
    notes: blank(input.notes),
  };
}

/** `autoDraft`: made by the system, so the inquiry stays "new" until a person has looked at it. */
export async function createQuote(tx: Tx, ctx: Ctx, input: QuoteInput, opts: { autoDraft?: boolean } = {}) {
  const quoteNo = await nextNumber(tx, ctx.tenantId, "quote");
  const row = await tx.quote.create({ data: { tenantId: ctx.tenantId, quoteNo, inquiryId: input.inquiryId ?? null, createdBy: ctx.actorId, ...quoteData(input) } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "quote.create", entity: "quote", entityId: row.id, after: { quoteNo, total: row.total } });
  // Quoting an inquiry that is still new moves it along, so the inbox shows what has been dealt with.
  if (input.inquiryId && !opts.autoDraft) {
    const moved = await tx.inquiry.updateMany({ where: { id: input.inquiryId, status: "NEW" }, data: { status: "QUOTED", updatedAt: new Date() } });
    if (moved.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "inquiry.status", entity: "inquiry", entityId: input.inquiryId, before: { status: "NEW" }, after: { status: "QUOTED" } });
  }
  return row;
}

/**
 * Accepted quotes are a record of what the customer agreed to, so they can't be edited; reopen to draft first.
 * Editing a sent quote takes it back to draft: the customer can't accept it until the new version is sent.
 */
export async function updateQuote(tx: Tx, ctx: Ctx, id: string, input: QuoteInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const before = await tx.quote.findUnique({ where: { id }, select: { status: true } });
  if (!before) return { ok: false, error: "That quote no longer exists." };
  if (before.status === "ACCEPTED") return { ok: false, error: "An accepted quote can't be changed. Reopen it as a draft first." };
  await tx.quote.update({ where: { id }, data: { ...quoteData(input), ...(before.status === "SENT" ? { status: "DRAFT" } : {}), updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "quote.update", entity: "quote", entityId: id });
  return { ok: true, id };
}

export async function listQuotes(tx: Tx, opts: { status?: string; limit?: number } = {}) {
  const status = QUOTE_STATUSES.includes(opts.status as QuoteStatus) ? opts.status : undefined;
  return tx.quote.findMany({ where: { status }, orderBy: { createdAt: "desc" }, take: opts.limit ?? 200 });
}

export async function quoteCounts(tx: Tx): Promise<Record<QuoteStatus, number>> {
  const rows = await tx.quote.groupBy({ by: ["status"], _count: { _all: true } });
  const out: Record<QuoteStatus, number> = { DRAFT: 0, SENT: 0, ACCEPTED: 0, REJECTED: 0 };
  for (const r of rows) if (r.status in out) out[r.status as QuoteStatus] = r._count._all;
  return out;
}

export async function setQuoteStatus(tx: Tx, ctx: Ctx, id: string, to: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await lockRow(tx, "quotes", id);
  const row = await tx.quote.findUnique({ where: { id }, select: { status: true } });
  if (!row) return { ok: false, error: "That quote no longer exists." };
  if (!canMoveQuote(row.status, to)) return { ok: false, error: `A ${QUOTE_STATUS_LABELS[row.status as QuoteStatus]?.toLowerCase() ?? row.status} quote can't be marked ${QUOTE_STATUS_LABELS[to as QuoteStatus]?.toLowerCase() ?? to}.` };
  if (to === "SENT" || to === "ACCEPTED") {
    const margin = await quoteMarginCheck(tx, id, ctx.hideCosts);
    if (margin) return { ok: false, error: margin };
  }
  await tx.quote.update({ where: { id }, data: { status: to, ...(to === "SENT" ? { sentAt: new Date(), viewedAt: null } : {}), ...(to === "DRAFT" ? { answeredAt: null, answeredBy: null, declineReason: null } : {}), updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "quote.status", entity: "quote", entityId: id, before: { status: row.status }, after: { status: to } });
  return { ok: true };
}

/**
 * Turns a quote into a shipment: route, mode and customer are carried over, and the quote is marked accepted. Asked twice it
 * returns the shipment already made. The consignee and packages are left for staff to fill in on the edit screen.
 */
export async function createShipmentFromQuote(tx: Tx, ctx: Ctx, quoteId: string): Promise<{ id: string; created: boolean } | null> {
  const q = await tx.quote.findUnique({ where: { id: quoteId } });
  if (!q) return null;
  if (q.shipmentId) {
    const existing = await tx.shipment.findUnique({ where: { id: q.shipmentId }, select: { id: true } });
    if (existing) return { id: existing.id, created: false };
  }
  // What the customer said about the cargo saves staff typing it again.
  const inq = q.inquiryId ? await tx.inquiry.findUnique({ where: { id: q.inquiryId } }) : null;
  const row = await createShipment(
    tx,
    ctx,
    {
      mode: q.mode as ShipmentMode,
      customerRef: "",
      shipper: { name: q.customerCompany || q.customerName, address: q.customerAddress ?? "", phone: inq?.phone ?? "", email: q.customerEmail ?? "", taxId: "" },
      consignee: { name: "", address: "", phone: "", email: "", taxId: "" },
      notifyParty: null,
      origin: q.origin,
      destination: q.destination,
      incoterm: "", carrier: "", vesselOrFlight: "", voyageNo: "", masterNo: "", houseNo: "", containerNo: "", sealNo: "",
      etd: "", eta: "",
      goods: inq?.cargo ?? "To be confirmed",
      marks: "",
      currency: q.currency,
      notes: `From quote ${q.quoteNo}.`,
      packages: [{ quantity: 1, packageType: "Other", description: (inq?.cargo ?? "To be confirmed").slice(0, 300), lengthCm: null, widthCm: null, heightCm: null, grossWeightKg: inq?.weightKg ?? null, marks: "", hsCode: "", declaredValue: null }],
    },
    { quoteId, inquiryId: q.inquiryId ?? undefined },
  );
  // The shipment belongs to the office that quoted it, also when the customer accepted (which no office does).
  if (q.officeId && row.officeId !== q.officeId) await tx.shipment.update({ where: { id: row.id }, data: { officeId: q.officeId } });
  if (inq && inq.status !== "WON") {
    await tx.inquiry.update({ where: { id: inq.id }, data: { status: "WON", updatedAt: new Date() } });
    await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "inquiry.status", entity: "inquiry", entityId: inq.id, before: { status: inq.status }, after: { status: "WON" } });
  }
  await tx.quote.update({ where: { id: quoteId }, data: { shipmentId: row.id, status: "ACCEPTED", updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "quote.status", entity: "quote", entityId: quoteId, before: { status: q.status }, after: { status: "ACCEPTED" } });
  return { id: row.id, created: true };
}

/** The error to show when a quote's margin is under the workspace minimum, or null when it is fine (or has no costs). */
export async function quoteMarginCheck(tx: Tx, id: string, hideCosts = false): Promise<string | null> {
  const q = await tx.quote.findUnique({ where: { id }, select: { lines: true, taxBp: true } });
  if (!q) return null;
  const { minMarginBp } = await getTenantConfig(tx);
  const t = computeTotals(linesOf(q.lines), q.taxBp);
  if (!belowMinimumMargin(t, minMarginBp)) return null;
  if (hideCosts) return "This price is below the lowest your account can offer. Raise it, or ask head office.";
  const sell = t.lines.filter((l) => l.costAmount !== null).reduce((n, l) => n + l.amount, 0);
  return `This quote's margin is ${marginBp(sell, t.cost) / 100}%, below your minimum of ${minMarginBp / 100}%. Raise the prices, or lower the minimum under Settings → Pricing.`;
}

/** Marks a quote sent (or sent again), after the margin check. The caller emails it. */
export async function markQuoteSent(tx: Tx, ctx: Ctx, id: string) {
  await lockRow(tx, "quotes", id);
  const q = await tx.quote.findUnique({ where: { id } });
  if (!q) return { ok: false as const, error: "That quote no longer exists." };
  if (q.status !== "DRAFT" && q.status !== "SENT") return { ok: false as const, error: "This quote has been answered. Reopen it as a draft to send a new version." };
  const margin = await quoteMarginCheck(tx, id, ctx.hideCosts);
  if (margin) return { ok: false as const, error: margin };
  const quote = await tx.quote.update({ where: { id }, data: { status: "SENT", sentAt: new Date(), viewedAt: null, updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "quote.send", entity: "quote", entityId: id, before: { status: q.status }, after: { status: "SENT", total: q.total } });
  return { ok: true as const, quote };
}

export type QuoteAnswer = { accept: boolean; by: string; via: string; today: string; termsHash?: string; reason?: string };

/**
 * The customer's yes or no, from the emailed link or the portal. The row is locked, so two clicks can't both win, and
 * the terms they saw must still be the terms on file. Yes creates the shipment, ready for its details.
 */
export async function answerQuote(tx: Tx, tenantId: string, id: string, a: QuoteAnswer): Promise<{ ok: true; shipmentId: string | null } | { ok: false; error: string }> {
  await lockRow(tx, "quotes", id);
  const q = await tx.quote.findUnique({ where: { id } });
  if (!q || q.status === "DRAFT") return { ok: false, error: "This quote is being updated. We'll send you the new version." };
  if (q.status !== "SENT") return { ok: false, error: "This quote has already been answered." };
  if (a.termsHash !== undefined && a.termsHash !== quoteTermsHash(q)) return { ok: false, error: "This quote changed since you opened it. Reload the page to see the new version." };
  if (a.accept && q.validUntil && q.validUntil.toISOString().slice(0, 10) < a.today) return { ok: false, error: "This quote has expired. Ask for a new price." };
  const answered = { answeredAt: new Date(), answeredBy: a.by.slice(0, 160), updatedAt: new Date() };
  if (!a.accept) {
    await tx.quote.update({ where: { id }, data: { status: "REJECTED", declineReason: blank(a.reason), ...answered } });
    await audit(tx, { tenantId, actorId: null, action: "quote.status", entity: "quote", entityId: id, before: { status: "SENT" }, after: { status: "REJECTED", by: a.via } });
    return { ok: true, shipmentId: null };
  }
  const made = await createShipmentFromQuote(tx, { tenantId, actorId: null }, id);
  if (!made) return { ok: false, error: "This quote isn't available." };
  await tx.quote.update({ where: { id }, data: { status: "ACCEPTED", ...answered } });
  await audit(tx, { tenantId, actorId: null, action: "quote.accept", entity: "quote", entityId: id, after: { by: a.by, via: a.via, total: q.total } });
  return { ok: true, shipmentId: made.id };
}
