"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminDb, withTenant } from "@/db";
import { parseEmails } from "@/lib/email-list";
import { MODE_LABELS } from "@/lib/domain";
import { PORTAL_COOKIE, PORTAL_LINK_TTL_HOURS, portalCookieOptions, signPortalSession } from "@/lib/portal-tokens";
import { inquirySchema, portalInviteSchema } from "@/lib/schemas";
import { localDateString } from "@/lib/tz";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { appBaseUrl } from "./base-url";
import { createInquiry } from "./inquiries";
import { applyPortalSetup, authenticatePortal, getPortalAuth, invitePortalUser, issuePortalLink, loadPortalOperator, respondToQuote, setPortalUserStatus } from "./portal";
import { formatInquiryNo, formatQuoteNo, getTenantConfig } from "./shared";
import { clearThrottle, throttle } from "./throttle";

const uuid = z.string().uuid();
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ipOf = async () => (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

async function tellStaff(tenantId: string, subject: string, lines: string[], path: string) {
  try {
    const [{ sendMail }] = await Promise.all([import("./mail")]);
    const config = await withTenant(tenantId, (tx) => getTenantConfig(tx));
    const base = await appBaseUrl().catch(() => process.env.APP_URL ?? "");
    const url = `${base}${path}`;
    for (const to of parseEmails(config.inquiryNotify)) await sendMail(to, { subject, text: `${lines.join("\n")}\n\n${url}\n`, html: `<p>${lines.map((l) => l.replace(/&/g, "&amp;").replace(/</g, "&lt;")).join("<br>")}</p><p><a href="${url}">${url}</a></p>` });
  } catch (e) {
    console.error("portal staff notice failed", e);
  }
}

// ---- Staff side

export async function invitePortalUserAction(f: FormData): Promise<ActionResult & { link?: string }> {
  const auth = await requireWrite("booking.create");
  const parsed = portalInviteSchema.safeParse({ name: text(f, "name"), email: text(f, "email"), company: text(f, "company") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const user = await withTenant(auth, (tx) => invitePortalUser(tx, { tenantId: auth.tenantId, actorId: auth.userId }, parsed.data));
  const slug = (await adminDb().tenant.findUniqueOrThrow({ where: { id: auth.tenantId }, select: { slug: true } })).slug;
  const link = await issuePortalLink(user.id, await appBaseUrl(), slug);
  const { sendMail } = await import("./mail");
  const { portalInviteEmail } = await import("@/lib/email-templates");
  const sent = await sendMail(user.email, portalInviteEmail({ name: user.name, operator: auth.tenant.name, url: link, hours: PORTAL_LINK_TTL_HOURS }));
  revalidatePath("/app/customers");
  return sent ? { ok: true, message: `Invitation emailed to ${user.email}` } : { ok: true, message: "Email isn't set up, so send them this link yourself:", link };
}

export async function portalLinkAction(f: FormData): Promise<ActionResult & { link?: string }> {
  const auth = await requireWrite("booking.create");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That customer no longer exists." };
  const u = await withTenant(auth, (tx) => tx.portalUser.findUnique({ where: { id }, select: { id: true, status: true } }));
  if (!u || u.status === "disabled") return { ok: false, error: "Turn the account back on first." };
  const slug = (await adminDb().tenant.findUniqueOrThrow({ where: { id: auth.tenantId }, select: { slug: true } })).slug;
  return { ok: true, message: "New one-time link (the old one stops working once this is used):", link: await issuePortalLink(u.id, await appBaseUrl(), slug) };
}

export async function setPortalUserStatusAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That customer no longer exists." };
  const disabled = text(f, "disable") === "1";
  await withTenant(auth, (tx) => setPortalUserStatus(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, disabled));
  revalidatePath("/app/customers");
  return { ok: true, message: disabled ? "Access removed" : "Access restored" };
}

// ---- Customer side

export type PortalLoginState = { error?: string; email?: string };

export async function portalLoginAction(slug: string, _prev: PortalLoginState, f: FormData): Promise<PortalLoginState> {
  const op = await loadPortalOperator(slug);
  if (!op) return { error: "This portal isn't available." };
  const email = text(f, "email").toLowerCase();
  const password = String(f.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };
  const key = `portal-login:${op.id}:${await ipOf()}:${email}`;
  const t = await throttle(key, 8, 15 * 60 * 1000);
  if (!t.allowed) return { error: `Too many attempts. Try again in ${Math.ceil(t.retryAfterSeconds / 60)} minute(s).`, email };
  const ok = await authenticatePortal(op.id, email, password);
  if (!ok) return { error: "That email and password don't match.", email };
  await clearThrottle(key);
  (await cookies()).set(PORTAL_COOKIE, await signPortalSession({ pid: ok.pid, tid: op.id }), portalCookieOptions);
  redirect(`/portal/${slug}`);
}

export async function portalSetPasswordAction(slug: string, token: string, _prev: PortalLoginState, f: FormData): Promise<PortalLoginState> {
  const password = String(f.get("password") ?? "");
  if (password !== String(f.get("confirm") ?? "")) return { error: "The two passwords don't match." };
  const res = await applyPortalSetup(token, password);
  if (!res.ok) return { error: res.error };
  (await cookies()).set(PORTAL_COOKIE, await signPortalSession({ pid: res.pid, tid: res.tid }), portalCookieOptions);
  redirect(`/portal/${slug}`);
}

export async function portalLogoutAction(slug: string): Promise<void> {
  (await cookies()).delete({ name: PORTAL_COOKIE, path: "/portal" });
  redirect(`/portal/${slug}/login`);
}

export async function portalRespondAction(slug: string, f: FormData): Promise<ActionResult> {
  const op = await loadPortalOperator(slug);
  if (!op) return { ok: false, error: "This portal isn't available." };
  const me = await getPortalAuth(op.id);
  if (!me) return { ok: false, error: "Please sign in again." };
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That quote isn't available." };
  const accept = text(f, "answer") === "accept";
  const today = localDateString(new Date(), op.timeZone);
  const res = await withTenant(op.id, (tx) => respondToQuote(tx, me, id, accept, today));
  if (!res.ok) return res;
  const q = await withTenant(op.id, (tx) => tx.quote.findUnique({ where: { id }, select: { quoteNo: true, origin: true, destination: true } }));
  if (q) void tellStaff(op.id, `Quote ${formatQuoteNo(q.quoteNo)} ${accept ? "accepted" : "declined"} by ${me.company || me.name}`, [`${me.name} (${me.email}) ${accept ? "accepted" : "declined"} quote ${formatQuoteNo(q.quoteNo)}: ${q.origin} → ${q.destination}.`], `/app/quotes/${id}`);
  revalidatePath(`/portal/${slug}`, "layout");
  return { ok: true, message: accept ? "Thank you, the quote is accepted. We'll be in touch to book it." : "Noted. Thank you for letting us know." };
}

export async function portalRequestQuoteAction(slug: string, raw: unknown): Promise<ActionResult> {
  const op = await loadPortalOperator(slug);
  if (!op) return { ok: false, error: "This portal isn't available." };
  const me = await getPortalAuth(op.id);
  if (!me) return { ok: false, error: "Please sign in again." };
  if (!(await throttle(`portal-request:${me.pid}`, 30, 24 * 3600 * 1000)).allowed) return { ok: false, error: "That's a lot of requests today. Please call us instead." };
  const parsed = inquirySchema.safeParse({ ...(raw as object), name: me.name, email: me.email, company: me.company ?? "" });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const row = await withTenant(op.id, (tx) => createInquiry(tx, { tenantId: op.id, actorId: null, source: "PORTAL" }, parsed.data));
  void tellStaff(op.id, `New quote request ${formatInquiryNo(row.inquiryNo)} from ${me.company || me.name}`, [`${me.name} asked for a price through the customer portal.`, `${MODE_LABELS[parsed.data.mode]}: ${parsed.data.origin} → ${parsed.data.destination}`, `Cargo: ${parsed.data.cargo}`], `/app/inquiries/${row.id}`);
  revalidatePath(`/portal/${slug}`, "layout");
  return { ok: true, message: `Request ${formatInquiryNo(row.inquiryNo)} sent. We'll reply with a quote.` };
}
