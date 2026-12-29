"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@/db";
import { MAX_EMAIL_CHARS, type Intake } from "@/lib/email-intake";
import { fieldErrors } from "@/lib/form-errors";
import { inquirySchema } from "@/lib/schemas";
import { AiError } from "./ai";
import { requireInternalWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { draftQuoteForInquiry, readEmail } from "./email-intake";
import { createInquiry } from "./inquiries";

export async function readEmailAction(text: string): Promise<ActionResult<Intake>> {
  const auth = await requireInternalWrite("booking.create");
  if (typeof text !== "string" || text.trim().length < 20) return { ok: false, error: "Paste the whole email first." };
  if (text.length > MAX_EMAIL_CHARS) return { ok: false, error: "That's too long. Paste only the message with the request." };
  try {
    return { ok: true, data: await readEmail(auth.tenantId, text) };
  } catch (e) {
    if (e instanceof AiError) return { ok: false, error: e.message };
    console.error("read email failed", e);
    return { ok: false, error: "The email couldn't be read just now. Fill in the details by hand." };
  }
}

/** Saves the checked details and drafts a quote when a rate fits. Returns where to go next. */
export async function createEmailInquiryAction(raw: unknown, emailText: string): Promise<ActionResult<{ path: string }>> {
  const auth = await requireInternalWrite("booking.create");
  const p = inquirySchema.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form.", fields: fieldErrors(p.error) };
  const ctx = { tenantId: auth.tenantId, actorId: auth.userId };
  const sourceText = String(emailText ?? "").replace(/\u0000/g, "").slice(0, MAX_EMAIL_CHARS) || undefined;
  try {
    const { inq, quote } = await withTenant(auth, async (tx) => {
      const inq = await createInquiry(tx, { ...ctx, source: "EMAIL", sourceText }, p.data);
      return { inq, quote: await draftQuoteForInquiry(tx, ctx, inq.id, { timeZone: auth.tenant.timeZone }) };
    });
    revalidatePath("/app/inquiries", "layout");
    revalidatePath("/app/quotes", "layout");
    return { ok: true, data: { path: quote ? `/app/quotes/${quote.id}` : `/app/inquiries/${inq.id}` } };
  } catch (e) {
    console.error("email inquiry failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
