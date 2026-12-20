"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { NUMBER_TYPES, startTracking, stopTracking, TrackingError, type NumberType } from "./tracking";

const uuid = z.string().uuid();
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function startTrackingAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const shipmentId = text(f, "shipmentId");
  const numberType = text(f, "numberType") as NumberType;
  if (!uuid.safeParse(shipmentId).success || !(numberType in NUMBER_TYPES)) return { ok: false, error: "Check the form." };
  try {
    await withTenant(auth, (tx) => startTracking(tx, { tenantId: auth.tenantId, actorId: auth.userId }, { shipmentId, numberType, number: text(f, "number"), scac: text(f, "scac") }));
    revalidatePath(`/app/shipments/${shipmentId}`);
    return { ok: true, message: "Tracking requested. Updates appear in the history as the container moves." };
  } catch (e) {
    if (e instanceof TrackingError) return { ok: false, error: e.message };
    console.error("start tracking failed", e);
    return { ok: false, error: "The tracking service couldn't be reached. Try again in a minute." };
  }
}

export async function stopTrackingAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That tracking no longer exists." };
  await withTenant(auth, (tx) => stopTracking(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id));
  revalidatePath("/app/shipments", "layout");
  return { ok: true, message: "Tracking stopped" };
}
