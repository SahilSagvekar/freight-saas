"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db";
import { requireWrite } from "./auth";
import type { ActionResult } from "./booking-actions";
import { audit, setTenantSetting } from "./shared";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const pct = (label: string, max: number) => z.coerce.number({ error: `${label} must be a number` }).min(0, `${label} can't be negative`).max(max, `${label} can't be more than ${max}%`);

async function save(f: () => Promise<void>, message: string): Promise<ActionResult> {
  try {
    await f();
    revalidatePath("/app", "layout");
    return { ok: true, message };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function savePricingSettingsAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("settings.manage");
  const p = z.object({ markup: pct("Markup", 1000), minMargin: pct("Minimum margin", 99) }).safeParse({ markup: text(f, "markup") || "0", minMargin: text(f, "minMargin") || "0" });
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form and try again." };
  return save(
    () =>
      withTenant(auth, async (tx) => {
        await setTenantSetting(tx, auth.tenantId, "defaultMarkupBp", Math.round(p.data.markup * 100));
        await setTenantSetting(tx, auth.tenantId, "minMarginBp", Math.round(p.data.minMargin * 100));
        await audit(tx, { tenantId: auth.tenantId, actorId: auth.userId, action: "settings.pricing", entity: "tenant", entityId: auth.tenantId, after: p.data });
      }),
    "Pricing saved",
  );
}

export async function savePortalSettingsAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("settings.manage");
  return save(
    () =>
      withTenant(auth, async (tx) => {
        await setTenantSetting(tx, auth.tenantId, "portalEnabled", f.get("enabled") === "on");
        await setTenantSetting(tx, auth.tenantId, "portalShowPrices", f.get("prices") === "on");
      }),
    "Customer portal saved",
  );
}

export async function saveCalculatorSettingsAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("settings.manage");
  return save(() => withTenant(auth, (tx) => setTenantSetting(tx, auth.tenantId, "calculatorEnabled", f.get("enabled") === "on")), "Calculator saved");
}

export async function saveEmailIntakeSettingsAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("settings.manage");
  return save(() => withTenant(auth, (tx) => setTenantSetting(tx, auth.tenantId, "emailIntakeEnabled", f.get("enabled") === "on")), "Email inbox saved");
}

export async function saveTrackingSettingsAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("settings.manage");
  const n = z.coerce.number().int().min(0, "Enter 0 or more").max(100_000).safeParse(text(f, "limit") || "0");
  if (!n.success) return { ok: false, error: n.error.issues[0]?.message ?? "Enter a whole number" };
  return save(() => withTenant(auth, (tx) => setTenantSetting(tx, auth.tenantId, "trackingMonthlyLimit", n.data)), "Tracking saved");
}

export async function createApiKeyAction(f: FormData): Promise<ActionResult & { link?: string }> {
  const auth = await requireWrite("settings.manage");
  if (auth.officeId) return { ok: false, error: "Only head office can create API keys." };
  const { createApiKey } = await import("./api-keys");
  const { key } = await withTenant(auth, (tx) => createApiKey(tx, { tenantId: auth.tenantId, actorId: auth.userId }, text(f, "name")));
  revalidatePath("/app/settings");
  return { ok: true, message: "Copy this key now. It won't be shown again.", link: key };
}

export async function revokeApiKeyAction(f: FormData): Promise<ActionResult> {
  const auth = await requireWrite("settings.manage");
  const id = text(f, "id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "That key no longer exists." };
  const { revokeApiKey } = await import("./api-keys");
  await withTenant(auth, (tx) => revokeApiKey(tx, { tenantId: auth.tenantId, actorId: auth.userId }, id));
  revalidatePath("/app/settings");
  return { ok: true, message: "Key revoked" };
}
