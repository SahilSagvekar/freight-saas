"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isUniqueViolation, withTenant } from "@/db";
import { fieldErrors } from "@/lib/form-errors";
import { carrierSchema, rateSchema } from "@/lib/schemas";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { archiveRate, createRate, saveCarrier, setCarrierActive, updateRate } from "./rates";

const uuid = z.string().uuid();
const text = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function saveCarrierAction(f: FormData): Promise<ActionResult & { id?: string }> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id") || null;
  if (id && !uuid.safeParse(id).success) return { ok: false, error: "That carrier no longer exists." };
  const parsed = carrierSchema.safeParse({ name: text(f, "name"), kind: text(f, "kind") || "CARRIER", mode: text(f, "mode"), code: text(f, "code"), email: text(f, "email"), contactName: text(f, "contactName"), phone: text(f, "phone"), notes: text(f, "notes") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  try {
    const row = await withTenant(auth, (tx) => saveCarrier(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, parsed.data));
    revalidatePath("/app/rates", "layout");
    return { ok: true, id: row.id, message: id ? "Carrier saved" : "Carrier added" };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, error: "You already have a carrier with that name." };
    console.error("save carrier failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function setCarrierActiveAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That carrier no longer exists." };
  const active = text(f, "active") === "1";
  await withTenant(auth, (tx) => setCarrierActive(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, active));
  revalidatePath("/app/rates", "layout");
  return { ok: true, message: active ? "Carrier restored" : "Carrier hidden" };
}

export async function saveRateAction(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await requireWrite("rates.manage");
  if (id !== null && !uuid.safeParse(id).success) return { ok: false, error: "That rate no longer exists." };
  const parsed = rateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again.", fields: fieldErrors(parsed.error) };
  const ctx = { tenantId: auth.tenantId, actorId: auth.userId };
  try {
    const res = await withTenant(auth, async (tx) => {
      if (parsed.data.carrierId && !(await tx.carrier.findUnique({ where: { id: parsed.data.carrierId }, select: { id: true } }))) return null;
      if (id) return (await updateRate(tx, ctx, id, parsed.data)) ? id : null;
      return (await createRate(tx, ctx, parsed.data)).id;
    });
    if (!res) return { ok: false, error: id ? "That rate no longer exists." : "That carrier no longer exists." };
    revalidatePath("/app/rates", "layout");
    return { ok: true, data: { id: res }, message: id ? "Rate saved" : "Rate added" };
  } catch (e) {
    console.error("save rate failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function archiveRateAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That rate no longer exists." };
  const restore = text(f, "restore") === "1";
  await withTenant(auth, (tx) => archiveRate(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, restore));
  revalidatePath("/app/rates", "layout");
  return { ok: true, message: restore ? "Rate restored" : "Rate archived" };
}

export async function uploadRateSheetAction(f: FormData): Promise<ActionResult & { id?: string }> {
  const auth = await requireWrite("rates.manage");
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file to upload." };
  const carrierId = text(f, "carrierId") || null;
  if (carrierId && !uuid.safeParse(carrierId).success) return { ok: false, error: "That carrier no longer exists." };
  const modeText = text(f, "mode");
  const mode = modeText === "OCEAN" || modeText === "AIR" || modeText === "GROUND" ? modeText : null;
  const currency = /^[A-Z]{3}$/.test(text(f, "currency")) ? text(f, "currency") : auth.tenant.baseCurrency;
  const ctx = { tenantId: auth.tenantId, actorId: auth.userId };
  const { readUpload, parseUpload, saveParsedSheet, saveFailedSheet, SheetError, AiError } = await import("./rate-sheets");
  const carrier = carrierId ? await withTenant(auth, (tx) => tx.carrier.findUnique({ where: { id: carrierId }, select: { id: true, name: true } })) : null;
  if (carrierId && !carrier) return { ok: false, error: "That carrier no longer exists." };
  try {
    const upload = await readUpload(file.name, file.type, Buffer.from(await file.arrayBuffer()));
    const result = await parseUpload(upload, { currency, mode, carrierName: carrier?.name ?? null });
    if (!result.rows.length) return { ok: false, error: "No rates were found in that file." };
    const row = await withTenant(auth, (tx) => saveParsedSheet(tx, ctx, { filename: file.name, carrierId: carrier?.id ?? null, result }));
    revalidatePath("/app/rates", "layout");
    return { ok: true, id: row.id, message: `${result.rows.length} rows read` };
  } catch (e) {
    if (e instanceof SheetError || e instanceof AiError) {
      await withTenant(auth, (tx) => saveFailedSheet(tx, ctx, { filename: file.name, carrierId: carrier?.id ?? null, error: e.message })).catch(() => undefined);
      return { ok: false, error: e.message };
    }
    console.error("rate sheet upload failed", e);
    return { ok: false, error: "That file couldn't be read. Try CSV, or the template." };
  }
}

export async function importRateSheetAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That rate sheet no longer exists." };
  const carrierId = text(f, "carrierId") || null;
  if (carrierId && !uuid.safeParse(carrierId).success) return { ok: false, error: "That carrier no longer exists." };
  const rowIndexes = f.getAll("row").map((v) => Number(v));
  const { importSheet } = await import("./rate-sheets");
  const res = await withTenant(auth, (tx) => importSheet(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, { rowIndexes, carrierId, replace: f.get("replace") === "on" }));
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/app/rates", "layout");
  return { ok: true, message: `${res.imported} rate${res.imported === 1 ? "" : "s"} imported${res.archived ? `, ${res.archived} older one${res.archived === 1 ? "" : "s"} archived` : ""}` };
}

export async function discardRateSheetAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That rate sheet no longer exists." };
  const { discardSheet } = await import("./rate-sheets");
  await withTenant(auth, (tx) => discardSheet(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id));
  revalidatePath("/app/rates", "layout");
  return { ok: true, message: "Sheet discarded" };
}

/** Saves a live rate the person chose (source LIVE) and opens a quote for it. */
export async function useLiveRateAction(f: FormData): Promise<void> {
  const auth = await requireWrite("rates.manage");
  let raw: unknown = null;
  try {
    raw = JSON.parse(text(f, "rate"));
  } catch {
    redirect("/app/quotes/instant");
  }
  const parsed = rateSchema.safeParse(raw);
  if (!parsed.success) return redirect("/app/quotes/instant");
  const data = parsed.data;
  const carrierName = text(f, "carrier").slice(0, 120);
  const ctx = { tenantId: auth.tenantId, actorId: auth.userId };
  const { carrierByName } = await import("./rates");
  const rate = await withTenant(auth, async (tx) => {
    const carrier = carrierName ? await carrierByName(tx, ctx, carrierName, data.mode) : null;
    return createRate(tx, ctx, { ...data, carrierId: carrier?.id ?? null, notes: [data.notes, "Live rate"].filter(Boolean).join(". ") }, { source: "LIVE" });
  });
  revalidatePath("/app/rates", "layout");
  const qty = Number(text(f, "qty"));
  redirect(`/app/quotes/new?${new URLSearchParams({ rate: rate.id, qty: String(qty > 0 ? qty : 1), markup: text(f, "markup") || "0", ...(text(f, "inquiry") ? { inquiry: text(f, "inquiry") } : {}) })}`);
}
