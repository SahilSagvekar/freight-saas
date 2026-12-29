"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { withTenant } from "@/db";
import { quoteEmail } from "@/lib/email-templates";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { quoteCode } from "@/lib/quote-code";
import { localDateString } from "@/lib/tz";
import { isInternal, requireWrite } from "./auth";
import { appBaseUrl } from "./base-url";
import type { ActionResult } from "./booking-actions";
import { mailConfigured, sendMail } from "./mail";
import { announceAnswer, quoteLinkOwner } from "./quote-link";
import { answerQuote, markQuoteSent } from "./quotes";
import { formatQuoteNo, getTenantConfig } from "./shared";
import { throttle } from "./throttle";

/** Staff: send (or send again). Always hands back the link, so it can go by WhatsApp when there is no email. */
export async function sendQuoteAction(f: FormData): Promise<ActionResult & { link?: string }> {
  const auth = await requireWrite("booking.create");
  const id = String(f.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "That quote no longer exists." };
  const message = String(f.get("message") ?? "").trim().slice(0, 1000);
  if (!(await throttle(`quote-send:${auth.tenantId}`, 300, 24 * 3600 * 1000)).allowed) return { ok: false, error: "You've sent a lot of quotes today. Try again tomorrow." };
  const res = await withTenant(auth, async (tx) => ({ sent: await markQuoteSent(tx, { tenantId: auth.tenantId, actorId: auth.userId, hideCosts: !isInternal(auth) }, id), config: await getTenantConfig(tx) }));
  if (!res.sent.ok) return res.sent;
  const q = res.sent.quote;
  const link = `${await appBaseUrl()}/q/${quoteCode(q.id)}`;
  revalidatePath("/app/quotes", "layout");
  if (!q.customerEmail) return { ok: true, message: "The quote has no customer email. Send them this link:", link };
  if (!mailConfigured()) return { ok: true, message: "Email isn't set up, so send them this link yourself:", link };
  const mail = quoteEmail({ operator: auth.tenant.name, customer: q.customerName, quoteNo: formatQuoteNo(q.quoteNo), route: `${q.origin} → ${q.destination}`, total: formatMoney(q.total, q.currency), validUntil: q.validUntil ? formatDate(q.validUntil) : null, message, url: link });
  const sent = await sendMail(q.customerEmail, mail, { replyTo: res.config.company.email || auth.email });
  return { ok: true, message: sent ? `Emailed to ${q.customerEmail}. The same link:` : "The email could not be sent. Send them this link yourself:", link };
}

const answerSchema = z.discriminatedUnion("accept", [
  z.object({ accept: z.literal(true), code: z.string().max(200), terms: z.string().max(64), name: z.string().trim().min(2, "Enter your full name").max(120) }),
  z.object({ accept: z.literal(false), code: z.string().max(200), terms: z.string().max(64), reason: z.string().trim().max(500).optional() }),
]);

/** Customer, no login: the signed code is what allows it. */
export async function answerQuoteLinkAction(raw: unknown): Promise<ActionResult> {
  const p = answerSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!(await throttle(`quote-answer:${ip}`, 30, 3600 * 1000)).allowed) return { ok: false, error: "Too many tries. Please try again later." };
  const owner = await quoteLinkOwner(p.data.code);
  if (!owner?.open) return { ok: false, error: "This quote isn't available. Please contact us." };
  const today = localDateString(new Date(), owner.timeZone);
  try {
    const res = await withTenant(owner.tenantId, async (tx) => {
      const q = await tx.quote.findUnique({ where: { id: owner.quoteId }, select: { customerName: true } });
      const d = p.data;
      return answerQuote(tx, owner.tenantId, owner.quoteId, { accept: d.accept, by: d.accept ? d.name : (q?.customerName ?? "Customer"), via: "link", today, termsHash: d.terms, reason: d.accept ? undefined : d.reason });
    });
    if (!res.ok) return res;
  } catch (e) {
    console.error("quote answer failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
  await announceAnswer(owner.tenantId, owner.quoteId);
  revalidatePath("/app/quotes", "layout");
  return { ok: true };
}
