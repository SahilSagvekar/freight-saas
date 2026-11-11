"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withTenant } from "@/db";
import { fieldErrors } from "@/lib/form-errors";
import { warehouseReceiptSchema } from "@/lib/schemas";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { assignReceipts, createReceipt, setReceiptStatus, shipmentFromReceipts, unassignReceipt, updateReceipt } from "./warehouse";

const uuid = z.string().uuid();
const refresh = () => {
  revalidatePath("/app/warehouse", "layout");
  revalidatePath("/app/shipments", "layout");
};

/** Create (id = null) or update a receipt from the receive-cargo form. */
export async function saveReceiptAction(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await requireWrite("booking.create");
  const parsed = warehouseReceiptSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again.", fields: fieldErrors(parsed.error) };
  if (id !== null && !uuid.safeParse(id).success) return { ok: false, error: "That receipt no longer exists." };
  const ctx = { tenantId: auth.tenantId, actorId: auth.userId };
  try {
    const res = await withTenant(auth.tenantId, async (tx) => {
      if (id) {
        const r = await updateReceipt(tx, ctx, id, parsed.data);
        return r.ok ? { ok: true as const, id } : r;
      }
      const row = await createReceipt(tx, ctx, parsed.data);
      return { ok: true as const, id: row.id };
    });
    if (!res.ok) return { ok: false, error: res.error };
    refresh();
    return { ok: true, data: { id: res.id }, message: id ? "Receipt saved" : "Cargo received" };
  } catch (e) {
    console.error("save receipt failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function setReceiptStatusAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const id = String(f.get("id") ?? "");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That receipt no longer exists." };
  const res = await withTenant(auth.tenantId, (tx) => setReceiptStatus(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, String(f.get("status") ?? "")));
  if (!res.ok) return res;
  refresh();
  return { ok: true, message: "Receipt updated" };
}

/** From the shipment page: tick on-hand receipts and add them. */
export async function assignReceiptsAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const shipmentId = String(f.get("shipmentId") ?? "");
  const ids = f.getAll("receiptId").map(String).filter((v) => uuid.safeParse(v).success);
  if (!uuid.safeParse(shipmentId).success) return { ok: false, error: "That shipment no longer exists." };
  const res = await withTenant(auth.tenantId, (tx) => assignReceipts(tx, { tenantId: auth.tenantId, actorId: auth.userId }, shipmentId, ids));
  if (!res.ok) return res;
  refresh();
  return { ok: true, message: `${res.added} receipt${res.added === 1 ? "" : "s"} added. Their packages are now on the shipment and its documents.` };
}

export async function unassignReceiptAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const id = String(f.get("id") ?? "");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That receipt no longer exists." };
  const res = await withTenant(auth.tenantId, (tx) => unassignReceipt(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id));
  if (!res.ok) return res;
  refresh();
  return { ok: true, message: "Taken off the shipment. The cargo is back on hand." };
}

export type ConsolidateState = { error?: string };

/** From the warehouse list: tick receipts, choose a mode, and open the new shipment to finish it. */
export async function consolidateAction(_prev: ConsolidateState, f: FormData): Promise<ConsolidateState> {
  const auth = await requireWrite("booking.create");
  const ids = f.getAll("receiptId").map(String).filter((v) => uuid.safeParse(v).success);
  const res = await withTenant(auth.tenantId, (tx) => shipmentFromReceipts(tx, { tenantId: auth.tenantId, actorId: auth.userId }, ids, String(f.get("mode") ?? ""), auth.tenant.baseCurrency));
  if (!res.ok) return { error: res.error };
  refresh();
  redirect(`/app/shipments/${res.id}/edit`);
}
