import type { Tx } from "@/db";
import { billableQuantity, isRateBasis } from "@/lib/rates";
import type { ShipmentMode } from "@/lib/shipment";
import { priceOptions, searchRates, type PricedOption } from "./rates";
import { getTenantConfig } from "./shared";

export type Cargo = { containers?: number; kg?: number; cbm?: number; pallets?: number; trucks?: number };

/** The markup a person quotes at: their office's own, else the workspace default. */
export async function markupFor(tx: Tx, office: { markupBp: number | null } | null): Promise<number> {
  if (office?.markupBp != null) return office.markupBp;
  return (await getTenantConfig(tx)).defaultMarkupBp;
}

/**
 * Every rate on a lane priced for this cargo. Each rate is charged on its own basis (per container, per kg, ...), so the
 * billable quantity is worked out per rate; rates the cargo doesn't say enough for (no weight for a per-kg rate) are skipped.
 */
export async function instantOptions(tx: Tx, q: { mode: ShipmentMode; origin: string; destination: string; equipment?: string; cargo: Cargo; markupBp: number; today: string; currency?: string }): Promise<PricedOption[]> {
  const rates = await searchRates(tx, { mode: q.mode, origin: q.origin, destination: q.destination, equipment: q.equipment, on: q.today });
  const out: PricedOption[] = [];
  for (const r of rates) {
    if (!isRateBasis(r.basis)) continue;
    const qty = billableQuantity(r.basis, q.cargo, q.mode);
    if (qty === null) continue;
    out.push(...priceOptions([r], qty, q.markupBp, q.currency));
  }
  return out.sort((a, b) => a.cost - b.cost);
}

export type Estimate = { sell: number; currency: string; transitDays: number | null; equipment: string; validTo: Date | null };

/**
 * What a customer may see of your rates: sell prices only (cost, margin and carrier stay private), cheapest first,
 * at the workspace markup. Used by the customer portal and the public calculator.
 */
export async function customerEstimates(tx: Tx, q: { mode: ShipmentMode; origin: string; destination: string; cargo: Cargo; today: string; limit?: number }): Promise<Estimate[]> {
  const markupBp = await markupFor(tx, null);
  const options = await instantOptions(tx, { ...q, markupBp });
  return options
    .sort((a, b) => a.sell - b.sell)
    .slice(0, q.limit ?? 5)
    .map((o) => ({ sell: o.sell, currency: o.rate.currency, transitDays: o.rate.transitDays, equipment: o.rate.equipment, validTo: o.rate.validTo }));
}
