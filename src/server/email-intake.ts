import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { adminDb, withTenant, type Tx } from "@/db";
import { billingAccess, type BillingStatus } from "@/lib/billing";
import { EMAIL_PROMPT, EMAIL_SCHEMA, MAX_EMAIL_CHARS, NOT_STATED, parseSender, readIntake, type Intake } from "@/lib/email-intake";
import { addDays } from "@/lib/freight-billing";
import { quoteLinesFromRate } from "@/lib/rates";
import { inquirySchema, type InquiryInput } from "@/lib/schemas";
import { secretKey } from "@/lib/session";
import { dayString, isShipmentMode } from "@/lib/shipment";
import { localDateString } from "@/lib/tz";
import { AiError, extractJson } from "./ai";
import { createInquiry, notifyInquiry } from "./inquiries";
import { instantOptions, markupChooser } from "./pricing";
import { createQuote } from "./quotes";
import { getTenantConfig } from "./shared";
import { clearThrottle, throttle } from "./throttle";

type Ctx = { tenantId: string; actorId: string | null };

/** Each read costs money, so a workspace gets a daily allowance. */
const DAILY_READS = 200;

export async function readEmail(tenantId: string, text: string): Promise<Intake> {
  if (!(await throttle(`ai-email:${tenantId}`, DAILY_READS, 24 * 3600 * 1000)).allowed) throw new AiError("You've read a lot of emails today. Fill in the details by hand, or try again tomorrow.");
  return readIntake(await extractJson({ instructions: EMAIL_PROMPT, text: text.slice(0, MAX_EMAIL_CHARS), schema: EMAIL_SCHEMA }));
}

/**
 * A draft quote for an inquiry from the best matching rate, or null when no rate fits what is known. It is only a
 * draft: a person checks and sends it. `rateId` picks one rate, when the customer chose it.
 */
export async function draftQuoteForInquiry(tx: Tx, ctx: Ctx, inquiryId: string, opts: { timeZone: string; rateId?: string }) {
  const inq = await tx.inquiry.findUnique({ where: { id: inquiryId } });
  if (!inq || !isShipmentMode(inq.mode)) return null;
  const today = localDateString(new Date(), opts.timeZone);
  const [config, markup] = await Promise.all([getTenantConfig(tx), markupChooser(tx, { customerEmail: inq.email })]);
  const options = await instantOptions(tx, { mode: inq.mode, origin: inq.origin, destination: inq.destination, equipment: inq.equipment ?? undefined, cargo: { containers: inq.containers ?? undefined, kg: inq.weightKg ?? undefined, cbm: inq.volumeCbm ?? undefined, pallets: inq.pallets ?? undefined }, markupBp: (r) => markup(r).bp, today });
  const o = opts.rateId ? options.find((x) => x.rate.id === opts.rateId) : options.sort((a, b) => a.sell - b.sell)[0];
  if (!o) return null;
  const until = addDays(today, config.quoteValidDays);
  const rateEnd = dayString(o.rate.validTo);
  return createQuote(
    tx,
    ctx,
    {
      customerName: inq.name, customerCompany: inq.company ?? "", customerEmail: inq.email, customerAddress: "",
      mode: inq.mode, origin: inq.origin, destination: inq.destination, validUntil: rateEnd && rateEnd < until ? rateEnd : until,
      currency: o.rate.currency, taxBp: config.freightTaxBp, notes: "", inquiryId,
      lines: quoteLinesFromRate({ ...o.rate, carrierName: o.rate.carrier?.name }, o.quantity, o.markupBp),
    },
    { autoDraft: true },
  );
}

// ---- Emails sent or forwarded to the workspace's own address

const tag = (slug: string) => createHmac("sha256", secretKey()).update(`inbound-email:${slug}`).digest("hex").slice(0, 10);
export const inboundConfigured = () => Boolean(process.env.INBOUND_EMAIL_DOMAIN && process.env.INBOUND_EMAIL_SECRET);

/** "island-freight.3f9a1c02bd@in.example.com": the tag keeps strangers from guessing it. */
export const inboundAddress = (slug: string) => (inboundConfigured() ? `${slug}.${tag(slug)}@${process.env.INBOUND_EMAIL_DOMAIN!.toLowerCase()}` : null);

export function slugFromAddress(to: string): string | null {
  const m = parseSender(to).email.match(/^([a-z0-9-]+)\.([0-9a-f]{10})@(.+)$/);
  if (!m || m[3] !== process.env.INBOUND_EMAIL_DOMAIN?.toLowerCase()) return null;
  return timingSafeEqual(Buffer.from(tag(m[1]!)), Buffer.from(m[2]!)) ? m[1]! : null;
}

export type InboundEmail = { to: string; from: string; subject: string; text: string; messageId?: string };

/** What was read, made complete enough to store: a lead is never lost because a detail was missing. */
export function intakeToInquiry(d: Intake, sender: { name: string; email: string }, subject: string): InquiryInput {
  const name = d.name || (d.email && d.email !== sender.email ? "" : sender.name) || d.email || sender.name || sender.email;
  return inquirySchema.parse({ ...d, name: name.slice(0, 120), email: d.email || sender.email, origin: d.origin || NOT_STATED, destination: d.destination || NOT_STATED, cargo: d.cargo || subject.slice(0, 500) || NOT_STATED });
}

/** Turns one received email into an inquiry and, when a rate fits, a draft quote. Safe to call twice for the same email. */
export async function receiveEmail(mail: InboundEmail): Promise<{ status: "created" | "duplicate" | "ignored"; inquiryId?: string }> {
  const slug = slugFromAddress(mail.to);
  const sender = parseSender(mail.from);
  if (!slug || !sender.email) return { status: "ignored" };
  const t = await adminDb().tenant.findUnique({ where: { slug } });
  if (!t || t.status !== "active" || t.workspaceKind !== "freight") return { status: "ignored" };
  if (billingAccess({ status: t.billingStatus as BillingStatus, trialEndsAt: t.trialEndsAt, currentPeriodEnd: t.currentPeriodEnd, pastDueSince: t.pastDueSince }).level !== "full") return { status: "ignored" };
  if (!(await withTenant(t.id, (tx) => getTenantConfig(tx))).emailIntakeEnabled) return { status: "ignored" };
  if (!(await throttle(`inbound-day:${t.id}`, 500, 24 * 3600 * 1000)).allowed) return { status: "ignored" };

  const once = `inbound:${t.id}:${createHash("sha256").update(mail.messageId || `${mail.from}\n${mail.subject}\n${mail.text}`).digest("hex")}`;
  if (!(await throttle(once, 1, 7 * 24 * 3600 * 1000)).allowed) return { status: "duplicate" };
  try {
    const source = `From: ${mail.from}\nSubject: ${mail.subject}\n\n${mail.text}`.replace(/\u0000/g, "").slice(0, MAX_EMAIL_CHARS);
    // If the AI is off or fails, the email still lands in the inbox with its full text.
    const read = await readEmail(t.id, source).catch((e) => {
      console.error("email intake: could not read", e instanceof Error ? e.message : e);
      return readIntake({});
    });
    const ctx = { tenantId: t.id, actorId: null };
    const row = await withTenant(t.id, (tx) => createInquiry(tx, { ...ctx, source: "EMAIL", sourceText: source }, intakeToInquiry(read, sender, mail.subject)));
    // A pricing problem must not undo the inquiry, so the draft is a separate step.
    await withTenant(t.id, (tx) => draftQuoteForInquiry(tx, ctx, row.id, { timeZone: t.timeZone })).catch((e) => console.error("email intake: no draft quote", e));
    // No automatic reply: the sender may be a colleague forwarding, or a mailing list.
    await notifyInquiry(t.id, row.id, { receipt: false });
    return { status: "created", inquiryId: row.id };
  } catch (e) {
    await clearThrottle(once); // let the provider's retry through
    throw e;
  }
}
