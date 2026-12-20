import { adminDb, withTenant, type Tx } from "@/db";
import type { Prisma } from "@/generated/prisma/client";
import { billingAccess, type BillingStatus } from "@/lib/billing";
import { MODE_LABELS } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { chargesOf, rateCost, type RateBasis } from "@/lib/rates";
import { rfqCode } from "@/lib/rfq-code";
import type { RateReplyInput, RateRequestInput } from "@/lib/schemas";
import { parseDay, type ShipmentMode } from "@/lib/shipment";
import { appBaseUrl } from "./base-url";
import { carrierByName, createRate } from "./rates";
import { audit, formatRateRequestNo, nextNumber } from "./shared";

type Ctx = { tenantId: string; actorId: string | null };
const blank = (v: string | null | undefined) => (v && v.trim() !== "" ? v.trim() : null);

export async function createRateRequest(tx: Tx, ctx: Ctx, input: RateRequestInput) {
  const requestNo = await nextNumber(tx, ctx.tenantId, "rate_request");
  const seen = new Set<string>();
  const recipients = input.recipients.filter((r) => {
    const k = r.email.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const row = await tx.rateRequest.create({
    data: {
      tenantId: ctx.tenantId,
      requestNo,
      mode: input.mode,
      origin: input.origin,
      destination: input.destination,
      cargo: input.cargo,
      equipment: blank(input.equipment),
      quantity: input.quantity ?? null,
      weightKg: input.weightKg ?? null,
      volumeCbm: input.volumeCbm ?? null,
      readyOn: parseDay(input.readyOn),
      replyBy: parseDay(input.replyBy),
      notes: blank(input.notes),
      inquiryId: input.inquiryId ?? null,
      createdBy: ctx.actorId,
      recipients: { create: recipients.map((r) => ({ tenantId: ctx.tenantId, carrierId: r.carrierId ?? null, name: r.name, email: r.email.toLowerCase() })) },
    },
    include: { recipients: true },
  });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "rate_request.create", entity: "rate_request", entityId: row.id, after: { requestNo, recipients: recipients.length } });
  return row;
}

export const replyUrl = (base: string, recipientId: string) => `${base}/rfq/${rfqCode(recipientId)}`;

/** Emails each recipient that hasn't been emailed yet (or `only` one, to resend). Returns who got an email. Never throws. */
export async function emailRateRequest(tenantId: string, requestId: string, only?: string): Promise<{ sent: string[]; failed: string[] }> {
  const [{ sendMail, mailConfigured }, { rateRequestEmail }] = await Promise.all([import("./mail"), import("@/lib/email-templates")]);
  const out = { sent: [] as string[], failed: [] as string[] };
  if (!mailConfigured()) return out;
  try {
    const req = await withTenant(tenantId, (tx) => tx.rateRequest.findUnique({ where: { id: requestId }, include: { recipients: true } }));
    if (!req) return out;
    const operator = (await adminDb().tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true } })).name;
    const base = await appBaseUrl().catch(() => process.env.APP_URL ?? "");
    for (const r of req.recipients) {
      if (only ? r.id !== only : r.emailedAt || r.status !== "PENDING") continue;
      const ok = await sendMail(r.email, rateRequestEmail({ operator, recipient: r.name, no: formatRateRequestNo(req.requestNo), route: `${req.origin} → ${req.destination}`, mode: MODE_LABELS[req.mode as ShipmentMode], cargo: req.cargo, details: requestDetails(req), replyBy: req.replyBy ? formatDate(req.replyBy) : null, url: replyUrl(base, r.id), notes: req.notes }));
      if (ok) {
        out.sent.push(r.email);
        await withTenant(tenantId, (tx) => tx.rateRequestRecipient.update({ where: { id: r.id }, data: { emailedAt: new Date() } }));
      } else out.failed.push(r.email);
    }
  } catch (e) {
    console.error("rate request email failed", e);
  }
  return out;
}

type ReqLike = { equipment: string | null; quantity: number | null; weightKg: number | null; volumeCbm: number | null; readyOn: Date | null };
export function requestDetails(r: ReqLike): string[] {
  return [
    r.equipment ? `Equipment: ${r.equipment}${r.quantity ? ` × ${r.quantity}` : ""}` : r.quantity ? `Quantity: ${r.quantity}` : null,
    r.weightKg ? `Weight: ${r.weightKg} kg` : null,
    r.volumeCbm ? `Volume: ${r.volumeCbm} CBM` : null,
    r.readyOn ? `Cargo ready: ${formatDate(r.readyOn)}` : null,
  ].filter((x): x is string => Boolean(x));
}

export const listRateRequests = (tx: Tx, opts: { status?: string } = {}) =>
  tx.rateRequest.findMany({ where: { status: opts.status === "OPEN" || opts.status === "CLOSED" ? opts.status : undefined }, orderBy: { createdAt: "desc" }, take: 200, include: { recipients: { select: { status: true } } } });

/** The quantity a reply is compared on: the request's own quantity when it matches the reply's basis, else weight or volume. */
export function comparisonQuantity(req: ReqLike, basis: RateBasis): number | null {
  if (basis === "PER_SHIPMENT") return 1;
  if (basis === "PER_KG") return req.weightKg ?? null;
  if (basis === "PER_CBM") return req.volumeCbm ?? null;
  return req.quantity ?? null;
}

/** A reply's total for the request, when it can be worked out. */
export function replyTotal(req: ReqLike, r: { replyAmount: number | null; replyBasis: string | null; replyCharges: unknown; replyCurrency: string | null }): number | null {
  if (r.replyAmount == null || !r.replyBasis || !r.replyCurrency) return null;
  const qty = comparisonQuantity(req, r.replyBasis as RateBasis);
  if (!qty) return null;
  try {
    return rateCost({ equipment: req.equipment ?? "", basis: r.replyBasis, buyAmount: r.replyAmount, minAmount: 0, charges: r.replyCharges, currency: r.replyCurrency }, qty).total;
  } catch {
    return null;
  }
}

export type PublicRfq = { tenantId: string; operator: string; recipient: { id: string; name: string; status: string; replyCurrency: string | null }; request: { no: string; status: string; mode: ShipmentMode; origin: string; destination: string; cargo: string; details: string[]; replyBy: Date | null; notes: string | null; currency: string } };

/** What the carrier's reply page shows. Null when the link is unknown, or the operator is suspended or lapsed. */
export async function loadPublicRfq(recipientId: string): Promise<PublicRfq | null> {
  const owner = await adminDb().rateRequestRecipient.findUnique({ where: { id: recipientId }, select: { tenantId: true, tenant: { select: { name: true, status: true, baseCurrency: true, billingStatus: true, trialEndsAt: true, currentPeriodEnd: true, pastDueSince: true } } } });
  if (!owner || owner.tenant.status !== "active") return null;
  const t = owner.tenant;
  if (billingAccess({ status: t.billingStatus as BillingStatus, trialEndsAt: t.trialEndsAt, currentPeriodEnd: t.currentPeriodEnd, pastDueSince: t.pastDueSince }).level !== "full") return null;
  const r = await withTenant(owner.tenantId, (tx) => tx.rateRequestRecipient.findUnique({ where: { id: recipientId }, include: { request: true } }));
  if (!r) return null;
  return {
    tenantId: owner.tenantId,
    operator: t.name,
    recipient: { id: r.id, name: r.name, status: r.status, replyCurrency: r.replyCurrency },
    request: { no: formatRateRequestNo(r.request.requestNo), status: r.request.status, mode: r.request.mode as ShipmentMode, origin: r.request.origin, destination: r.request.destination, cargo: r.request.cargo, details: requestDetails(r.request), replyBy: r.request.replyBy, notes: r.request.notes, currency: t.baseCurrency },
  };
}

/** Stores a carrier's answer. They may change it while the request is open; a closed request takes no more replies. */
export async function recordReply(tx: Tx, recipientId: string, input: RateReplyInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await tx.rateRequestRecipient.findUnique({ where: { id: recipientId }, include: { request: { select: { status: true, tenantId: true } } } });
  if (!r) return { ok: false, error: "This link is no longer valid." };
  if (r.request.status !== "OPEN") return { ok: false, error: "This request has closed, so it can't take more prices. Thank you." };
  const data: Prisma.RateRequestRecipientUpdateInput = input.decline
    ? { status: "DECLINED", replyNotes: blank(input.notes), replyAmount: null, replyCurrency: null, replyBasis: null, replyCharges: undefined, replyTransitDays: null, replyValidTo: null, repliedAt: new Date() }
    : { status: "REPLIED", replyCurrency: input.currency, replyBasis: input.basis, replyAmount: input.amount, replyCharges: input.charges as Prisma.InputJsonValue, replyTransitDays: input.transitDays ?? null, replyValidTo: parseDay(input.validTo), replyNotes: blank(input.notes), repliedAt: new Date() };
  await tx.rateRequestRecipient.update({ where: { id: recipientId }, data });
  await audit(tx, { tenantId: r.request.tenantId, actorId: null, action: input.decline ? "rate_request.decline" : "rate_request.reply", entity: "rate_request", entityId: r.requestId, after: { recipient: r.email } });
  return { ok: true };
}

/** Turns a reply into a reusable rate (source REQUEST). Saving twice returns the same rate. */
export async function saveReplyAsRate(tx: Tx, ctx: Ctx, recipientId: string): Promise<{ ok: true; rateId: string } | { ok: false; error: string }> {
  const r = await tx.rateRequestRecipient.findUnique({ where: { id: recipientId }, include: { request: true } });
  if (!r) return { ok: false, error: "That reply no longer exists." };
  if (r.rateId && (await tx.rate.findUnique({ where: { id: r.rateId }, select: { id: true } }))) return { ok: true, rateId: r.rateId };
  if (r.status !== "REPLIED" || r.replyAmount == null || !r.replyCurrency || !r.replyBasis) return { ok: false, error: "There is no price in this reply yet." };
  const carrier = r.carrierId ? await tx.carrier.findUnique({ where: { id: r.carrierId } }) : await carrierByName(tx, ctx, r.name, r.request.mode as ShipmentMode);
  const rate = await createRate(
    tx,
    ctx,
    {
      carrierId: carrier?.id ?? null,
      mode: r.request.mode as ShipmentMode,
      origin: r.request.origin,
      destination: r.request.destination,
      equipment: r.request.equipment || "General",
      basis: r.replyBasis as RateBasis,
      currency: r.replyCurrency,
      buyAmount: r.replyAmount,
      minAmount: 0,
      charges: chargesOf(r.replyCharges),
      transitDays: r.replyTransitDays,
      validFrom: "",
      validTo: r.replyValidTo ? r.replyValidTo.toISOString().slice(0, 10) : "",
      notes: [`From ${formatRateRequestNo(r.request.requestNo)}`, r.replyNotes].filter(Boolean).join(". ").slice(0, 1000),
    },
    { source: "REQUEST" },
  );
  await tx.rateRequestRecipient.update({ where: { id: recipientId }, data: { rateId: rate.id } });
  return { ok: true, rateId: rate.id };
}

export async function setRateRequestStatus(tx: Tx, ctx: Ctx, id: string, status: "OPEN" | "CLOSED") {
  const res = await tx.rateRequest.updateMany({ where: { id }, data: { status, updatedAt: new Date() } });
  if (res.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "rate_request.status", entity: "rate_request", entityId: id, after: { status } });
  return res.count > 0;
}

export async function addRecipient(tx: Tx, ctx: Ctx, requestId: string, r: { carrierId: string | null; name: string; email: string }) {
  const req = await tx.rateRequest.findUnique({ where: { id: requestId }, include: { recipients: { select: { email: true } } } });
  if (!req) return null;
  if (req.recipients.some((x) => x.email === r.email.toLowerCase())) return null;
  return tx.rateRequestRecipient.create({ data: { tenantId: ctx.tenantId, requestId, carrierId: r.carrierId, name: r.name, email: r.email.toLowerCase() } });
}
