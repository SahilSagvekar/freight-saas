"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withTenant } from "@/db";
import { fieldErrors } from "@/lib/form-errors";
import { readRfqCode } from "@/lib/rfq-code";
import { rateReplySchema, rateRequestSchema } from "@/lib/schemas";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { addRecipient, createRateRequest, emailRateRequest, loadPublicRfq, recordReply, saveReplyAsRate, setRateRequestStatus } from "./rate-requests";
import { throttle } from "./throttle";

const uuid = z.string().uuid();
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function createRateRequestAction(raw: unknown): Promise<ActionResult<{ id: string; emailed: number }>> {
  const auth = await requireWrite("rates.manage");
  const parsed = rateRequestSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again.", fields: fieldErrors(parsed.error) };
  try {
    const row = await withTenant(auth, (tx) => createRateRequest(tx, { tenantId: auth.tenantId, actorId: auth.userId }, parsed.data));
    const mail = await emailRateRequest(auth.tenantId, row.id);
    revalidatePath("/app/rates", "layout");
    return { ok: true, data: { id: row.id, emailed: mail.sent.length } };
  } catch (e) {
    console.error("rate request failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function resendRateRequestAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id");
  const recipient = text(f, "recipient");
  if (!uuid.safeParse(id).success || !uuid.safeParse(recipient).success) return { ok: false, error: "That request no longer exists." };
  const owns = await withTenant(auth, (tx) => tx.rateRequestRecipient.findFirst({ where: { id: recipient, requestId: id }, select: { id: true } }));
  if (!owns) return { ok: false, error: "That request no longer exists." };
  const res = await emailRateRequest(auth.tenantId, id, recipient);
  revalidatePath(`/app/rates/requests/${id}`);
  return res.sent.length ? { ok: true, message: "Email sent" } : { ok: false, error: "The email couldn't be sent. Copy the link and send it yourself." };
}

export async function addRecipientAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That request no longer exists." };
  const carrierId = text(f, "carrierId") || null;
  const p = z.object({ name: z.string().min(1, "Enter a name").max(120), email: z.string().email("Enter a valid email").max(200) }).safeParse({ name: text(f, "name"), email: text(f, "email") });
  let who = p.success ? p.data : null;
  if (carrierId) {
    if (!uuid.safeParse(carrierId).success) return { ok: false, error: "That carrier no longer exists." };
    const c = await withTenant(auth, (tx) => tx.carrier.findUnique({ where: { id: carrierId } }));
    if (!c?.email) return { ok: false, error: "That carrier has no pricing email. Add one under Carriers." };
    who = { name: c.name, email: c.email };
  }
  if (!who) return { ok: false, error: p.success ? "Choose a carrier or enter a name and email." : (p.error.issues[0]?.message ?? "Check the form") };
  const row = await withTenant(auth, (tx) => addRecipient(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, { carrierId, ...who! }));
  if (!row) return { ok: false, error: "They are already on this request." };
  await emailRateRequest(auth.tenantId, id, row.id);
  revalidatePath(`/app/rates/requests/${id}`);
  return { ok: true, message: "Added" };
}

export async function setRateRequestStatusAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That request no longer exists." };
  const status = text(f, "status") === "OPEN" ? "OPEN" : "CLOSED";
  await withTenant(auth, (tx) => setRateRequestStatus(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, status));
  revalidatePath("/app/rates/requests", "layout");
  return { ok: true, message: status === "OPEN" ? "Reopened" : "Closed" };
}

/** "Save as rate", or with `quote` set, save and open the instant quote for it. */
export async function saveReplyAsRateAction(f: FormData): Promise<void> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "recipient");
  const back = text(f, "back");
  if (!uuid.safeParse(id).success) redirect("/app/rates/requests");
  const res = await withTenant(auth, (tx) => saveReplyAsRate(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id));
  revalidatePath("/app/rates", "layout");
  if (!res.ok) redirect(back && back.startsWith("/app/") ? back : "/app/rates/requests");
  if (f.get("quote") === "1") {
    const qty = text(f, "qty");
    redirect(`/app/quotes/new?${new URLSearchParams({ rate: res.rateId, qty: qty && Number(qty) > 0 ? qty : "1", ...(text(f, "inquiry") ? { inquiry: text(f, "inquiry") } : {}) })}`);
  }
  redirect(back && back.startsWith("/app/") ? back : "/app/rates");
}

/** The carrier's reply, from the public page. The request comes from the signed code, never from the form. */
export async function submitRateReplyAction(code: string, raw: unknown): Promise<ActionResult> {
  const recipientId = readRfqCode(code);
  if (!recipientId) return { ok: false, error: "This link isn't valid." };
  const op = await loadPublicRfq(recipientId);
  if (!op) return { ok: false, error: "This request isn't available any more." };
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!(await throttle(`rfq-reply:${recipientId}:${ip}`, 20, 60 * 60 * 1000)).allowed) return { ok: false, error: "Too many attempts. Please try again later." };
  const parsed = rateReplySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again.", fields: fieldErrors(parsed.error) };
  const res = await withTenant(op.tenantId, (tx) => recordReply(tx, recipientId, parsed.data));
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, message: parsed.data.decline ? "Thanks for letting us know." : "Thank you. Your price has been sent." };
}
