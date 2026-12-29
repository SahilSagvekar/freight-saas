"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withTenant, type Tx } from "@/db";
import { BillingMathError, linesOf, type BillLine } from "@/lib/freight-billing";
import { restoreCosts } from "@/lib/line-costs";
import { quoteLinesFromRate } from "@/lib/rates";
import { fieldErrors } from "@/lib/form-errors";
import { freightInvoiceSchema, quoteSchema } from "@/lib/schemas";
import { localDateString } from "@/lib/tz";
import { isInternal, requireWrite, type AuthContext } from "./auth";
import type { ActionResult } from "./booking-actions";
import { createFreightInvoice, setFreightInvoiceStatus, updateFreightInvoice } from "./freight-invoices";
import { createQuote, createShipmentFromQuote, setQuoteStatus, updateQuote } from "./quotes";

const uuid = z.string().uuid();

/** Lines as they should be stored. Agents never see costs, so theirs are put back from what the server already knows. */
async function linesToStore(tx: Tx, auth: AuthContext, sent: BillLine[], from: { saved?: () => Promise<{ lines: unknown } | null>; rateId?: string | null; currency: string }): Promise<BillLine[]> {
  if (isInternal(auth)) return sent;
  const known = linesOf((await from.saved?.())?.lines);
  const rate = from.rateId ? await tx.rate.findUnique({ where: { id: from.rateId }, include: { carrier: { select: { name: true } } } }) : null;
  if (rate && rate.currency === from.currency) {
    // Unit costs don't depend on the quantity, unless the minimum charge applied (its line says so).
    const atMinimum = sent.some((l) => l.description.endsWith(", minimum charge"));
    known.push(...quoteLinesFromRate({ ...rate, minAmount: atMinimum ? rate.minAmount : 0, carrierName: rate.carrier?.name }, atMinimum ? 0.000001 : 1, 0));
  }
  return restoreCosts(sent, known);
}

export async function saveQuoteAction(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await requireWrite("booking.create");
  const parsed = quoteSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again.", fields: fieldErrors(parsed.error) };
  if (id !== null && !uuid.safeParse(id).success) return { ok: false, error: "That quote no longer exists." };
  const ctx = { tenantId: auth.tenantId, actorId: auth.userId };
  try {
    const res = await withTenant(auth, async (tx) => {
      const lines = await linesToStore(tx, auth, parsed.data.lines, { saved: id ? () => tx.quote.findUnique({ where: { id }, select: { lines: true } }) : undefined, rateId: parsed.data.rateId, currency: parsed.data.currency });
      const input = { ...parsed.data, lines, inquiryId: isInternal(auth) ? parsed.data.inquiryId : null };
      if (id) return updateQuote(tx, ctx, id, input);
      const row = await createQuote(tx, ctx, input);
      return { ok: true as const, id: row.id };
    });
    if (!res.ok) return { ok: false, error: res.error };
    revalidatePath("/app/quotes", "layout");
    revalidatePath("/app/inquiries", "layout");
    return { ok: true, data: { id: res.id }, message: id ? "Quote saved" : "Quote created" };
  } catch (e) {
    if (e instanceof BillingMathError) return { ok: false, error: e.message };
    console.error("save quote failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function setQuoteStatusAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const id = String(f.get("id") ?? "");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That quote no longer exists." };
  const res = await withTenant(auth, (tx) => setQuoteStatus(tx, { tenantId: auth.tenantId, actorId: auth.userId, hideCosts: !isInternal(auth) }, id, String(f.get("status") ?? "")));
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/app/quotes", "layout");
  return { ok: true, message: "Quote updated" };
}

/** "Accepted: make it a shipment." Opens the new shipment for editing. */
export async function quoteToShipmentAction(f: FormData): Promise<void> {
  const auth = await requireWrite("booking.create");
  const id = String(f.get("id") ?? "");
  if (!uuid.safeParse(id).success) redirect("/app/quotes");
  const made = await withTenant(auth, (tx) => createShipmentFromQuote(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id));
  if (!made) redirect("/app/quotes");
  revalidatePath("/app/quotes", "layout");
  revalidatePath("/app/shipments", "layout");
  redirect(`/app/shipments/${made.id}/edit`);
}

export async function saveInvoiceAction(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await requireWrite("payment.record");
  const parsed = freightInvoiceSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again.", fields: fieldErrors(parsed.error) };
  if (id !== null && !uuid.safeParse(id).success) return { ok: false, error: "That invoice no longer exists." };
  const ctx = { tenantId: auth.tenantId, actorId: auth.userId };
  try {
    const res = await withTenant(auth, async (tx) => {
      const { quoteId } = parsed.data;
      const saved = id ? () => tx.freightInvoice.findUnique({ where: { id }, select: { lines: true } }) : quoteId ? () => tx.quote.findUnique({ where: { id: quoteId }, select: { lines: true } }) : undefined;
      const input = { ...parsed.data, lines: await linesToStore(tx, auth, parsed.data.lines, { saved, currency: parsed.data.currency }) };
      if (id) return updateFreightInvoice(tx, ctx, id, input);
      const row = await createFreightInvoice(tx, ctx, input);
      return { ok: true as const, id: row.id };
    });
    if (!res.ok) return { ok: false, error: res.error };
    revalidatePath("/app/invoices", "layout");
    return { ok: true, data: { id: res.id }, message: id ? "Invoice saved" : "Invoice created" };
  } catch (e) {
    if (e instanceof BillingMathError) return { ok: false, error: e.message };
    console.error("save invoice failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function setInvoiceStatusAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("payment.record");
  const id = String(f.get("id") ?? "");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That invoice no longer exists." };
  const today = localDateString(new Date(), auth.tenant.timeZone);
  const res = await withTenant(auth, (tx) => setFreightInvoiceStatus(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, String(f.get("status") ?? ""), today));
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/app/invoices", "layout");
  return { ok: true, message: "Invoice updated" };
}
