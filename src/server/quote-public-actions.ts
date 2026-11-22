"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { adminDb, withTenant } from "@/db";
import { quoteCode } from "@/lib/quote-code";
import { quoteTermsHash } from "@/lib/quote-terms";
import { requireWrite } from "./auth";
import { appBaseUrl } from "./base-url";
import type { ActionResult } from "./booking-actions";
import { sendMail, mailConfigured } from "./mail";
import { createShipmentFromQuote } from "./quotes";
import { audit, formatQuoteNo, getTenantConfig } from "./shared";
import { throttle } from "./throttle";
import { quoteSentEmail, quoteAcceptedEmail, quoteDeclinedEmail } from "@/lib/email-templates";
import { readQuoteCode } from "@/lib/quote-code";
import { localDateString } from "@/lib/tz";
import { formatMoney } from "@/lib/money";

const uuid = z.string().uuid();

/**
 * Staff action: send (or re-send) the quote to the customer by email.
 * Returns the shareable link so staff can copy it even when mail isn't configured.
 */
export async function sendQuoteAction(id: string): Promise<ActionResult<{ link: string; mailed: boolean }>> {
  const auth = await requireWrite("booking.create");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That quote no longer exists." };

  const link = await withTenant(auth.tenantId, async (tx) => {
    const q = await tx.quote.findUnique({ where: { id } });
    if (!q) return null;
    if (q.status === "ACCEPTED" || q.status === "REJECTED") return null;
    if (!q.customerEmail) return "NO_EMAIL" as const;

    const hash = quoteTermsHash(q);
    await tx.quote.update({
      where: { id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        viewedAt: null, // reset on re-send so "viewed" reflects the current version
        termsHash: hash,
        updatedAt: new Date(),
      },
    });
    await audit(tx, {
      tenantId: auth.tenantId,
      actorId: auth.userId,
      action: "quote.send",
      entity: "quote",
      entityId: id,
      after: { status: "SENT", hash },
    });
    return q;
  });

  if (link === null) return { ok: false, error: "That quote no longer exists or cannot be sent in its current state." };
  if (link === "NO_EMAIL") return { ok: false, error: "Add a customer email address to the quote before sending." };

  const base = await appBaseUrl();
  const code = quoteCode(id);
  const quoteLink = `${base}/q/${code}`;

  // Send email (best-effort — if no SMTP, just return the link).
  let mailed = false;
  if (mailConfigured()) {
    // Reload the quote (after the transaction) to get the number and totals.
    const q = await withTenant(auth.tenantId, (tx) => tx.quote.findUnique({ where: { id } }));
    if (q?.customerEmail) {
      const config = await withTenant(auth.tenantId, (tx) => getTenantConfig(tx));
      const operatorEmail = config.company.email || undefined;
      const email = quoteSentEmail({
        operator: auth.tenant.name,
        quoteNo: formatQuoteNo(q.quoteNo),
        route: `${q.origin} → ${q.destination}`,
        total: formatMoney(q.total, q.currency),
        url: quoteLink,
      });
      mailed = await sendMail(q.customerEmail, email, { replyTo: operatorEmail });
    }
  }

  revalidatePath("/app/quotes", "layout");
  return { ok: true, data: { link: quoteLink, mailed }, message: mailed ? "Quote sent by email" : "Quote link ready (email not configured)" };
}

// ─── Public actions (called from /q/[code] page) ───────────────────────────

const acceptSchema = z.object({
  code: z.string().min(1).max(200),
  name: z.string().trim().min(2, "Enter your full name").max(120),
  termsHash: z.string().min(1, "Quote terms hash missing"),
});

const declineSchema = z.object({
  code: z.string().min(1).max(200),
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

/**
 * Public (no auth) action to accept a quote from the customer-facing /q/<code> page.
 * The tenant is derived solely from the signed code — never from the request body.
 */
export async function acceptQuoteAction(raw: unknown): Promise<ActionResult<{ shipmentId: string }>> {
  const parsed = acceptSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { code, name, termsHash } = parsed.data;

  const quoteId = readQuoteCode(code);
  if (!quoteId) return { ok: false, error: "Invalid or expired link." };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

  // Throttle: 10 per hour per IP, 20 per day per code.
  const [byIp, byCode] = await Promise.all([
    throttle(`quote-accept-ip:${ip}`, 10, 60 * 60 * 1000),
    throttle(`quote-accept-code:${quoteId}`, 20, 24 * 60 * 60 * 1000),
  ]);
  if (!byIp.allowed || !byCode.allowed) return { ok: false, error: "Too many requests. Please try again later." };

  // Find the tenant from the quote id using adminDb (tenant must never come from the request).
  const owner = await adminDb().quote.findUnique({ where: { id: quoteId }, select: { tenantId: true, tenant: { select: { status: true, timeZone: true } } } });
  if (!owner || owner.tenant.status !== "active") return { ok: false, error: "This quote is not available." };

  const timeZone = owner.tenant.timeZone ?? "UTC";
  const today = localDateString(new Date(), timeZone);

  try {
    const result = await withTenant(owner.tenantId, async (tx) => {
      // Row lock prevents double-accept race.
      const q = await tx.$queryRaw<{ id: string; status: string; valid_until: Date | null; terms_hash: string | null; shipment_id: string | null }[]>`
        SELECT id, status, valid_until, terms_hash, shipment_id FROM quotes WHERE id = ${quoteId}::uuid FOR UPDATE`;
      const row = q[0];
      if (!row) return { ok: false as const, error: "Quote not found." };

      // Idempotent: already accepted → return the existing shipment.
      if (row.status === "ACCEPTED" && row.shipment_id) {
        return { ok: true as const, shipmentId: row.shipment_id, alreadyAccepted: true };
      }

      if (row.status !== "SENT") return { ok: false as const, error: "This quote is no longer available to accept." };

      // Expiry check.
      if (row.valid_until) {
        const validUntilStr = row.valid_until.toISOString().slice(0, 10);
        if (validUntilStr < today) return { ok: false as const, error: "This quote has expired. Please contact us for an updated quote." };
      }

      // Stale-price check: the hash the customer saw must match the current hash.
      const currentHash = quoteTermsHash({
        lines: (await tx.quote.findUnique({ where: { id: quoteId }, select: { lines: true } }))?.lines,
        subtotal: 0, // will be overridden below
        taxTotal: 0,
        total: 0,
        currency: "",
        taxBp: 0,
        validUntil: row.valid_until,
      });
      // Re-compute with the real data.
      const full = await tx.quote.findUnique({ where: { id: quoteId } });
      if (!full) return { ok: false as const, error: "Quote not found." };
      const realHash = quoteTermsHash(full);
      if (termsHash !== realHash) {
        return { ok: false as const, error: "This quote was updated since you last viewed it. Please refresh the page to review the new version." };
      }

      // Create the shipment (idempotent if called twice inside the same transaction somehow).
      const made = await createShipmentFromQuote(tx, { tenantId: owner.tenantId, actorId: null }, quoteId);
      if (!made) return { ok: false as const, error: "Failed to create shipment from quote." };

      // Record acceptance details.
      await tx.quote.update({
        where: { id: quoteId },
        data: {
          acceptedAt: new Date(),
          acceptedByName: name.trim(),
          acceptedIp: ip,
          updatedAt: new Date(),
        },
      });
      await audit(tx, { tenantId: owner.tenantId, actorId: null, action: "quote.accept", entity: "quote", entityId: quoteId, after: { acceptedByName: name.trim(), ip } });
      return { ok: true as const, shipmentId: made.id, alreadyAccepted: false };
    });

    if (!result.ok) return { ok: false, error: result.error };

    // Email the operator (best-effort, never fails the accept).
    void notifyQuoteAccepted(owner.tenantId, quoteId, name).catch((e) => console.error("quote accept notification failed", e));

    return { ok: true, data: { shipmentId: result.shipmentId }, message: result.alreadyAccepted ? "Already accepted" : "Quote accepted" };
  } catch (e) {
    console.error("acceptQuoteAction failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function declineQuoteAction(raw: unknown): Promise<ActionResult> {
  const parsed = declineSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { code, reason } = parsed.data;

  const quoteId = readQuoteCode(code);
  if (!quoteId) return { ok: false, error: "Invalid or expired link." };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

  const [byIp, byCode] = await Promise.all([
    throttle(`quote-decline-ip:${ip}`, 10, 60 * 60 * 1000),
    throttle(`quote-decline-code:${quoteId}`, 20, 24 * 60 * 60 * 1000),
  ]);
  if (!byIp.allowed || !byCode.allowed) return { ok: false, error: "Too many requests. Please try again later." };

  const owner = await adminDb().quote.findUnique({ where: { id: quoteId }, select: { tenantId: true, tenant: { select: { status: true } } } });
  if (!owner || owner.tenant.status !== "active") return { ok: false, error: "This quote is not available." };

  try {
    const result = await withTenant(owner.tenantId, async (tx) => {
      const q = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT id, status FROM quotes WHERE id = ${quoteId}::uuid FOR UPDATE`;
      const row = q[0];
      if (!row) return { ok: false as const, error: "Quote not found." };
      if (row.status === "REJECTED") return { ok: true as const }; // idempotent
      if (row.status !== "SENT") return { ok: false as const, error: "This quote can't be declined in its current state." };

      await tx.quote.update({
        where: { id: quoteId },
        data: { status: "REJECTED", declineReason: reason?.trim() || null, updatedAt: new Date() },
      });
      await audit(tx, { tenantId: owner.tenantId, actorId: null, action: "quote.decline", entity: "quote", entityId: quoteId, after: { reason: reason?.trim() || null } });
      return { ok: true as const };
    });

    if (!result.ok) return { ok: false, error: result.error };

    void notifyQuoteDeclined(owner.tenantId, quoteId, reason ?? null).catch((e) => console.error("quote decline notification failed", e));
    return { ok: true, message: "Response recorded" };
  } catch (e) {
    console.error("declineQuoteAction failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

// ─── Notification helpers ───────────────────────────────────────────────────

async function getStaffEmail(tenantId: string): Promise<string | null> {
  const config = await withTenant(tenantId, (tx) => getTenantConfig(tx));
  if (config.company.email) return config.company.email;
  // Fall back to the owner's email.
  const owner = await adminDb().membership.findFirst({
    where: { tenantId, role: { name: "Owner" }, status: "active" },
    select: { user: { select: { email: true } } },
  });
  return owner?.user.email ?? null;
}

async function notifyQuoteAccepted(tenantId: string, quoteId: string, acceptedByName: string): Promise<void> {
  const [to, q] = await Promise.all([
    getStaffEmail(tenantId),
    withTenant(tenantId, (tx) => tx.quote.findUnique({ where: { id: quoteId } })),
    adminDb().tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
  ]);
  if (!to || !q) return;
  const operatorName = (await adminDb().tenant.findUnique({ where: { id: tenantId }, select: { name: true } }))?.name ?? "";
  const base = await appBaseUrl().catch(() => "");
  const email = quoteAcceptedEmail({
    operator: operatorName,
    quoteNo: formatQuoteNo(q.quoteNo),
    acceptedBy: acceptedByName,
    route: `${q.origin} → ${q.destination}`,
    total: formatMoney(q.total, q.currency),
    url: `${base}/app/quotes/${quoteId}`,
  });
  await sendMail(to, email);
}

async function notifyQuoteDeclined(tenantId: string, quoteId: string, reason: string | null): Promise<void> {
  const [to, q, operator] = await Promise.all([
    getStaffEmail(tenantId),
    withTenant(tenantId, (tx) => tx.quote.findUnique({ where: { id: quoteId } })),
    adminDb().tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
  ]);
  if (!to || !q) return;
  const base = await appBaseUrl().catch(() => "");
  const email = quoteDeclinedEmail({
    operator: operator?.name ?? "",
    quoteNo: formatQuoteNo(q.quoteNo),
    route: `${q.origin} → ${q.destination}`,
    reason,
    url: `${base}/app/quotes/${quoteId}`,
  });
  await sendMail(to, email);
}
