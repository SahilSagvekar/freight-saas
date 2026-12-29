"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { addShipmentFile, deleteShipmentFile, setFileShared } from "./shipment-files";

const uuid = z.string().uuid();
const text = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function uploadShipmentFileAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const id = text(f, "shipmentId");
  const file = f.get("file");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That shipment no longer exists." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file first." };
  const res = await addShipmentFile(auth, id, file, { actorId: auth.userId, shared: f.get("shared") === "on" }, async (tx) => Boolean(await tx.shipment.findUnique({ where: { id }, select: { id: true } })));
  if (!res.ok) return res;
  revalidatePath(`/app/shipments/${id}`);
  return { ok: true, message: "File added" };
}

export async function shareShipmentFileAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That file no longer exists." };
  const shared = text(f, "shared") === "1";
  const ok = await withTenant(auth, (tx) => setFileShared(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, shared));
  revalidatePath("/app/shipments", "layout");
  return ok ? { ok: true } : { ok: false, error: "That file no longer exists." };
}

export async function deleteShipmentFileAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That file no longer exists." };
  const ok = await deleteShipmentFile(auth, auth.userId, id);
  revalidatePath("/app/shipments", "layout");
  return ok ? { ok: true } : { ok: false, error: "That file no longer exists." };
}
