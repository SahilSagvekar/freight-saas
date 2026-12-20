import { adminDb, withTenant } from "@/db";
import { billingAccess, type BillingStatus } from "@/lib/billing";
import { getTenantConfig } from "./shared";

export type CalculatorOperator = { id: string; name: string; timeZone: string; thanks: string };

/** The operator behind /calculate/<slug>, or null: unknown, suspended, lapsed, or calculator switched off. */
export async function loadCalculatorOperator(slug: string): Promise<CalculatorOperator | null> {
  const t = await adminDb().tenant.findUnique({ where: { slug } });
  if (!t || t.status !== "active" || t.workspaceKind !== "freight") return null;
  if (billingAccess({ status: t.billingStatus as BillingStatus, trialEndsAt: t.trialEndsAt, currentPeriodEnd: t.currentPeriodEnd, pastDueSince: t.pastDueSince }).level !== "full") return null;
  const config = await withTenant(t.id, (tx) => getTenantConfig(tx));
  if (!config.calculatorEnabled) return null;
  return { id: t.id, name: t.name, timeZone: t.timeZone, thanks: config.inquiryThanks };
}

