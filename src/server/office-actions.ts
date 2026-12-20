"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isUniqueViolation, withTenant } from "@/db";
import { officeSchema } from "@/lib/schemas";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { assignMemberOffice, moveToOffice, saveOffice, setOfficeActive } from "./offices";

const uuid = z.string().uuid();
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function saveOfficeAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("team.manage");
  if (auth.officeId) return { ok: false, error: "Only head office can manage offices." };
  const id = text(f, "id") || null;
  if (id && !uuid.safeParse(id).success) return { ok: false, error: "That office no longer exists." };
  const markupText = text(f, "markup").replace(/%$/, "").trim();
  if (markupText !== "" && !/^\d+(\.\d{1,2})?$/.test(markupText)) return { ok: false, error: "Enter the markup like 12 or 12.5, or leave it blank" };
  const parsed = officeSchema.safeParse({ name: text(f, "name"), code: text(f, "code"), kind: text(f, "kind") || "OFFICE", country: text(f, "country"), email: text(f, "email"), markupBp: markupText === "" ? null : Math.round(Number(markupText) * 100) });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  try {
    await withTenant(auth, (tx) => saveOffice(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, parsed.data));
    revalidatePath("/app/offices");
    return { ok: true, message: id ? "Saved" : "Office added" };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, error: "You already have an office with that name." };
    console.error(e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function setOfficeActiveAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("team.manage");
  if (auth.officeId) return { ok: false, error: "Only head office can manage offices." };
  const id = text(f, "id");
  if (!uuid.safeParse(id).success) return { ok: false, error: "That office no longer exists." };
  const active = text(f, "active") === "1";
  await withTenant(auth, (tx) => setOfficeActive(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id, active));
  revalidatePath("/app/offices");
  return { ok: true, message: active ? "Office reopened" : "Office closed: its people can no longer sign in" };
}

export async function assignMemberOfficeAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("team.manage");
  if (auth.officeId) return { ok: false, error: "Only head office can move people between offices." };
  const mid = text(f, "membershipId");
  const officeId = text(f, "officeId") || null;
  if (!uuid.safeParse(mid).success || (officeId && !uuid.safeParse(officeId).success)) return { ok: false, error: "Choose a person and an office." };
  const res = await withTenant(auth, (tx) => assignMemberOffice(tx, { tenantId: auth.tenantId, actorId: auth.userId }, mid, officeId));
  if (!res.ok) return res;
  revalidatePath("/app/offices");
  return { ok: true, message: "Saved" };
}

export async function moveToOfficeAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("booking.create");
  if (auth.officeId) return { ok: false, error: "Only head office can move records between offices." };
  const kind = text(f, "kind");
  const id = text(f, "id");
  const officeId = text(f, "officeId") || null;
  if (!["quote", "shipment", "invoice"].includes(kind) || !uuid.safeParse(id).success || (officeId && !uuid.safeParse(officeId).success)) return { ok: false, error: "Check the form." };
  const ok = await withTenant(auth, (tx) => moveToOffice(tx, { tenantId: auth.tenantId, actorId: auth.userId }, kind as "quote" | "shipment" | "invoice", id, officeId));
  if (!ok) return { ok: false, error: "That record or office no longer exists." };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Moved" };
}
