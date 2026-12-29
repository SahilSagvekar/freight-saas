import type { Tx } from "@/db";
import { pickRule, type RateFacts } from "@/lib/margin-rules";
import { billableQuantity, isRateBasis } from "@/lib/rates";
import type { ShipmentMode } from "@/lib/shipment";
import { priceOptions, searchRates, type PricedOption, type RateRow } from "./rates";
import { getTenantConfig } from "./shared";

export type Cargo = { containers?: number; kg?: number; cbm?: number; pallets?: number; trucks?: number };

/** The markup a person quotes at: their office's own, else the workspace default. */
export async function markupFor(tx: Tx, office: { markupBp: number | null } | null): Promise<number> {
  if (office?.markupBp != null) return office.markupBp;
  return (await getTenantConfig(tx)).defaultMarkupBp;
}

export type Markup = { bp: number; rule: string | null };

/** The markup for each rate: the most specific margin rule that fits the customer and lane, else the office's or workspace's default. */
export async function markupChooser(tx: Tx, p: { office?: { markupBp: number | null } | null; customerEmail?: string | null }): Promise<(rate: RateFacts) => Markup> {
  const rules = await tx.marginRule.findMany({ where: { active: true }, orderBy: { updatedAt: "desc" }, take: 1000 });
  const fallback = await markupFor(tx, p.office ?? null);
  return (rate) => {
    const rule = pickRule(rules, rate, p.customerEmail);
    return rule ? { bp: rule.markupBp, rule: rule.name } : { bp: fallback, rule: null };
  };
}

/**
 * Every rate on a lane priced for this cargo. Each rate is charged on its own basis (per container, per kg, ...), so the
 * billable quantity is worked out per rate; rates the cargo doesn't say enough for (no weight for a per-kg rate) are skipped.
 */
export async function instantOptions(tx: Tx, q: { mode: ShipmentMode; origin: string; destination: string; equipment?: string; cargo: Cargo; markupBp: number | ((rate: RateRow) => number); today: string; currency?: string }): Promise<PricedOption[]> {
  const rates = await searchRates(tx, { mode: q.mode, origin: q.origin, destination: q.destination, equipment: q.equipment, on: q.today });
  const out: PricedOption[] = [];
  for (const r of rates) {
    if (!isRateBasis(r.basis)) continue;
    const qty = billableQuantity(r.basis, q.cargo, q.mode);
    if (qty === null) continue;
    out.push(...priceOptions([r], qty, typeof q.markupBp === "number" ? q.markupBp : q.markupBp(r), q.currency));
  }
  return out.sort((a, b) => a.cost - b.cost);
}

export type Estimate = { rateId: string; sell: number; currency: string; transitDays: number | null; equipment: string; validTo: Date | null };

/**
 * What a customer may see of your rates: sell prices only (cost, margin and carrier stay private), cheapest first,
 * at the workspace markup or the margin rule that fits them. Used by the customer portal and the public calculator.
 */
export async function customerEstimates(tx: Tx, q: { mode: ShipmentMode; origin: string; destination: string; cargo: Cargo; today: string; limit?: number; customerEmail?: string | null }): Promise<Estimate[]> {
  const markup = await markupChooser(tx, { customerEmail: q.customerEmail });
  const options = await instantOptions(tx, { ...q, markupBp: (r) => markup(r).bp });
  return options
    .sort((a, b) => a.sell - b.sell)
    .slice(0, q.limit ?? 5)
    .map((o) => ({ rateId: o.rate.id, sell: o.sell, currency: o.rate.currency, transitDays: o.rate.transitDays, equipment: o.rate.equipment, validTo: o.rate.validTo }));
}
