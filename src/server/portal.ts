import { cookies } from "next/headers";
import { cache } from "react";
import { adminDb, withTenant, type Tx } from "@/db";
import { billingAccess, type BillingStatus } from "@/lib/billing";
import { hashPassword, passwordProblem, verifyPassword, burnPasswordCheck } from "@/lib/password";
import { PORTAL_COOKIE, signPortalSetup, verifyPortalSession, verifyPortalSetup } from "@/lib/portal-tokens";
import type { PortalInviteInput } from "@/lib/schemas";
import { sessionStillValid } from "@/lib/session";
import { passwordFingerprint } from "@/lib/tokens";
import { audit, getTenantConfig } from "./shared";

/**
 * The customer portal. Customers are not staff: they have their own table, cookie and sign-in, and see only quotes,
 * shipments and invoices that carry their email address. Passwords live behind the admin connection, like staff ones.
 */
type Ctx = { tenantId: string; actorId: string | null };

/** The app role can't read password_hash, so every tenant-side query on portal_users names its columns. */
export const PORTAL_USER_COLUMNS = { id: true, tenantId: true, email: true, name: true, company: true, status: true, lastLoginAt: true, createdAt: true } as const;

export type PortalOperator = { id: string; name: string; slug: string; baseCurrency: string; timeZone: string; showPrices: boolean };

export async function loadPortalOperator(slug: string): Promise<PortalOperator | null> {
  const t = await adminDb().tenant.findUnique({ where: { slug } });
  if (!t || t.status !== "active" || t.workspaceKind !== "freight") return null;
  if (billingAccess({ status: t.billingStatus as BillingStatus, trialEndsAt: t.trialEndsAt, currentPeriodEnd: t.currentPeriodEnd, pastDueSince: t.pastDueSince }).level !== "full") return null;
  const config = await withTenant(t.id, (tx) => getTenantConfig(tx));
  if (!config.portalEnabled) return null;
  return { id: t.id, name: t.name, slug: t.slug, baseCurrency: t.baseCurrency, timeZone: t.timeZone, showPrices: config.portalShowPrices };
}

export async function invitePortalUser(tx: Tx, ctx: Ctx, input: PortalInviteInput) {
  const email = input.email.toLowerCase();
  const existing = await tx.portalUser.findFirst({ where: { email }, select: PORTAL_USER_COLUMNS });
  const row = existing
    ? await tx.portalUser.update({ where: { id: existing.id }, data: { name: input.name, company: input.company || null, status: existing.status === "disabled" ? "invited" : existing.status }, select: PORTAL_USER_COLUMNS })
    : await tx.portalUser.create({ data: { tenantId: ctx.tenantId, email, name: input.name, company: input.company || null, status: "invited" }, select: PORTAL_USER_COLUMNS });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: existing ? "portal_user.reinvite" : "portal_user.invite", entity: "portal_user", entityId: row.id, after: { email } });
  return row;
}

export async function setPortalUserStatus(tx: Tx, ctx: Ctx, id: string, disabled: boolean) {
  const u = await tx.portalUser.findUnique({ where: { id }, select: { id: true } });
  if (!u) return false;
  await tx.portalUser.update({ where: { id }, data: disabled ? { status: "disabled", sessionsValidFrom: new Date() } : { status: "invited" }, select: { id: true } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: disabled ? "portal_user.disable" : "portal_user.enable", entity: "portal_user", entityId: id });
  return true;
}

/** A one-time "choose your password" link. Single use: it carries a fingerprint of the current password hash. */
export async function issuePortalLink(portalUserId: string, base: string, slug: string): Promise<string> {
  const u = await adminDb().portalUser.findUniqueOrThrow({ where: { id: portalUserId }, select: { passwordHash: true } });
  const token = await signPortalSetup({ pid: portalUserId, fp: passwordFingerprint(u.passwordHash ?? `none:${portalUserId}`) });
  return `${base.replace(/\/+$/, "")}/portal/${slug}/set-password?token=${encodeURIComponent(token)}`;
}

async function setupTarget(token: string | null | undefined) {
  const claims = await verifyPortalSetup(token);
  if (!claims) return null;
  const u = await adminDb().portalUser.findUnique({ where: { id: claims.pid }, select: { id: true, tenantId: true, email: true, name: true, passwordHash: true, status: true } });
  if (!u || u.status === "disabled" || passwordFingerprint(u.passwordHash ?? `none:${u.id}`) !== claims.fp) return null;
  return u;
}

export async function describePortalSetup(token: string | null | undefined) {
  const u = await setupTarget(token);
  return u ? { name: u.name, email: u.email, tenantId: u.tenantId } : null;
}

export async function applyPortalSetup(token: string, password: string): Promise<{ ok: true; pid: string; tid: string } | { ok: false; error: string }> {
  const problem = passwordProblem(password);
  if (problem) return { ok: false, error: problem };
  const u = await setupTarget(token);
  if (!u) return { ok: false, error: "This link has expired or was already used. Ask for a new one." };
  const changed = await adminDb().portalUser.updateMany({ where: { id: u.id, passwordHash: u.passwordHash }, data: { passwordHash: await hashPassword(password), status: "active", sessionsValidFrom: new Date(Date.now() - 1000) } });
  if (changed.count === 0) return { ok: false, error: "This link was already used. Ask for a new one." };
  return { ok: true, pid: u.id, tid: u.tenantId };
}

export async function authenticatePortal(tenantId: string, email: string, password: string): Promise<{ pid: string } | null> {
  const u = await adminDb().portalUser.findUnique({ where: { tenantId_email: { tenantId, email: email.trim().toLowerCase() } }, select: { id: true, passwordHash: true, status: true } });
  if (!u?.passwordHash || u.status !== "active") {
    await burnPasswordCheck(password);
    return null;
  }
  if (!(await verifyPassword(password, u.passwordHash))) return null;
  await adminDb().portalUser.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
  return { pid: u.id };
}

export type PortalAuth = { pid: string; tenantId: string; email: string; name: string; company: string | null };

/** The signed-in customer for this operator, re-checked against the database on every request. */
export const getPortalAuth = cache(async (tenantId: string): Promise<PortalAuth | null> => {
  const claims = await verifyPortalSession((await cookies()).get(PORTAL_COOKIE)?.value);
  if (!claims || claims.tid !== tenantId) return null;
  const u = await adminDb().portalUser.findUnique({ where: { id: claims.pid }, select: { id: true, tenantId: true, email: true, name: true, company: true, status: true, sessionsValidFrom: true } });
  if (!u || u.tenantId !== tenantId || u.status !== "active" || !sessionStillValid(claims.iat, u.sessionsValidFrom)) return null;
  return { pid: u.id, tenantId: u.tenantId, email: u.email, name: u.name, company: u.company };
});

// ---- What a customer may see. Every query is filtered by their email inside their operator's tenant.

const SHOWN_QUOTES = ["SENT", "ACCEPTED", "REJECTED"];

export const portalQuotes = (tx: Tx, email: string) =>
  tx.quote.findMany({ where: { customerEmail: email, status: { in: SHOWN_QUOTES } }, orderBy: { createdAt: "desc" }, take: 100 });

export const portalQuote = (tx: Tx, email: string, id: string) => tx.quote.findFirst({ where: { id, customerEmail: email, status: { in: SHOWN_QUOTES } } });

export const portalInvoices = (tx: Tx, email: string) =>
  tx.freightInvoice.findMany({ where: { customerEmail: email, status: { not: "VOID" } }, orderBy: { issuedOn: "desc" }, take: 100 });

export const portalInvoice = (tx: Tx, email: string, id: string) => tx.freightInvoice.findFirst({ where: { id, customerEmail: email, status: { not: "VOID" } } });

/** Shipments where the customer is shipper, consignee or notify party, or that came from one of their quotes. */
export async function portalShipments(tx: Tx, email: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    select s.id from shipments s
    where lower(s.shipper->>'email') = ${email} or lower(s.consignee->>'email') = ${email} or lower(s.notify_party->>'email') = ${email}
       or s.quote_id in (select q.id from quotes q where q.customer_email = ${email})
    order by s.created_at desc limit 100`;
  if (!rows.length) return [];
  return tx.shipment.findMany({ where: { id: { in: rows.map((r) => r.id) }, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, include: { events: { orderBy: { createdAt: "desc" }, take: 1 } } });
}

/** Accept or decline a sent quote. Expired quotes can't be accepted: the customer should ask for a fresh price. */
export async function respondToQuote(tx: Tx, auth: PortalAuth, id: string, accept: boolean, today: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const q = await portalQuote(tx, auth.email, id);
  if (!q) return { ok: false, error: "That quote isn't available." };
  if (q.status !== "SENT") return { ok: false, error: "This quote has already been answered." };
  if (accept && q.validUntil && q.validUntil.toISOString().slice(0, 10) < today) return { ok: false, error: "This quote has expired. Ask for a new price." };
  const to = accept ? "ACCEPTED" : "REJECTED";
  await tx.quote.update({ where: { id }, data: { status: to, updatedAt: new Date() } });
  await audit(tx, { tenantId: auth.tenantId, actorId: null, action: "quote.status", entity: "quote", entityId: id, before: { status: "SENT" }, after: { status: to, by: `portal:${auth.email}` } });
  return { ok: true };
}
