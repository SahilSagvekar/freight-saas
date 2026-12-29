"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db";
import { percentToBp } from "@/lib/freight-billing";
import { marginRuleSchema } from "@/lib/schemas";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { audit } from "./shared";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function addMarginRuleAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  if (text(f, "markup") === "") return { ok: false, error: "Enter a markup like 12 or 12.5" };
  const p = marginRuleSchema.safeParse({ name: text(f, "name"), customer: text(f, "customer"), mode: text(f, "mode"), origin: text(f, "origin"), destination: text(f, "destination"), equipment: text(f, "equipment"), carrierId: text(f, "carrierId"), markupBp: Number.parseInt(String(percentToBp(text(f, "markup")) ?? ""), 10) });
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };
  const d = p.data;
  const ok = await withTenant(auth, async (tx) => {
    if (d.carrierId && !(await tx.carrier.findUnique({ where: { id: d.carrierId }, select: { id: true } }))) return false;
    const row = await tx.marginRule.create({ data: { tenantId: auth.tenantId, name: d.name, customer: d.customer || null, mode: d.mode || null, origin: d.origin || null, destination: d.destination || null, equipment: d.equipment || null, carrierId: d.carrierId || null, markupBp: d.markupBp } });
    await audit(tx, { tenantId: auth.tenantId, actorId: auth.userId, action: "margin_rule.create", entity: "margin_rule", entityId: row.id, after: d });
    return true;
  });
  if (!ok) return { ok: false, error: "That carrier no longer exists." };
  revalidatePath("/app/rates/margins");
  return { ok: true, message: "Rule added" };
}

export async function deleteMarginRuleAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("rates.manage");
  const id = text(f, "id");
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "That rule no longer exists." };
  await withTenant(auth, async (tx) => {
    const res = await tx.marginRule.deleteMany({ where: { id } });
    if (res.count) await audit(tx, { tenantId: auth.tenantId, actorId: auth.userId, action: "margin_rule.delete", entity: "margin_rule", entityId: id });
  });
  revalidatePath("/app/rates/margins");
  return { ok: true };
}
