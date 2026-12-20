/** Buy rates and how they turn into quote lines. Pure: safe in client code. Money is minor units. */
import type { BillLine } from "./freight-billing";
import { MAX_MINOR } from "./freight-billing";
import type { ShipmentMode } from "./shipment";

export const RATE_BASES = ["PER_CONTAINER", "PER_CBM", "PER_KG", "PER_SHIPMENT", "PER_TRUCK", "PER_PALLET"] as const;
export type RateBasis = (typeof RATE_BASES)[number];
export const BASIS_LABELS: Record<RateBasis, string> = {
  PER_CONTAINER: "per container",
  PER_CBM: "per CBM",
  PER_KG: "per kg",
  PER_SHIPMENT: "per shipment",
  PER_TRUCK: "per truck",
  PER_PALLET: "per pallet",
};
/** What the quantity counts, for form labels: "Containers", "CBM", ... */
export const BASIS_UNIT: Record<RateBasis, string> = {
  PER_CONTAINER: "Containers",
  PER_CBM: "CBM",
  PER_KG: "kg",
  PER_SHIPMENT: "Shipments",
  PER_TRUCK: "Trucks",
  PER_PALLET: "Pallets",
};
export const isRateBasis = (v: unknown): v is RateBasis => typeof v === "string" && (RATE_BASES as readonly string[]).includes(v);

export const RATE_SOURCES = ["MANUAL", "SHEET", "REQUEST", "LIVE"] as const;
export type RateSource = (typeof RATE_SOURCES)[number];
export const SOURCE_LABELS: Record<RateSource, string> = { MANUAL: "Typed in", SHEET: "Rate sheet", REQUEST: "Rate request", LIVE: "Live rate" };

export const CARRIER_KINDS = ["CARRIER", "AGENT", "TRUCKER"] as const;
export type CarrierKind = (typeof CARRIER_KINDS)[number];
export const CARRIER_KIND_LABELS: Record<CarrierKind, string> = { CARRIER: "Carrier", AGENT: "Agent", TRUCKER: "Trucker" };

/** Suggestions for the equipment box; any text is allowed. */
export const EQUIPMENT_SUGGESTIONS: Record<ShipmentMode, string[]> = {
  OCEAN: ["20GP", "40GP", "40HC", "45HC", "20RF", "40RF", "LCL"],
  AIR: ["General cargo", "Dangerous goods", "Perishables"],
  GROUND: ["FTL", "LTL", "Pallet"],
};
export const DEFAULT_BASIS: Record<ShipmentMode, RateBasis> = { OCEAN: "PER_CONTAINER", AIR: "PER_KG", GROUND: "PER_TRUCK" };

export type RateCharge = { name: string; amount: number; per: "UNIT" | "SHIPMENT" };

/** Reads stored surcharges, ignoring anything malformed. */
export function chargesOf(json: unknown): RateCharge[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x) => {
    const c = x as Partial<RateCharge> | null;
    if (!c || typeof c.name !== "string" || typeof c.amount !== "number" || !Number.isFinite(c.amount) || c.amount < 0) return [];
    return [{ name: c.name, amount: Math.round(c.amount), per: c.per === "SHIPMENT" ? "SHIPMENT" : "UNIT" }];
  });
}

export type RateLike = { equipment: string; basis: string; buyAmount: number; minAmount: number; charges: unknown; currency: string; carrierName?: string | null };

export type CostLine = { description: string; quantity: number; unitCost: number };
export type RateCost = { lines: CostLine[]; freight: number; surcharges: number; total: number; minimumApplied: boolean };

const amount = (q: number, unit: number) => Math.round(q * unit);

/**
 * What a rate costs for `quantity` units of its basis: freight (never under the minimum) plus surcharges, each either
 * per unit or once per shipment. Returned as cost lines ready to become quote lines.
 */
export function rateCost(rate: RateLike, quantity: number): RateCost {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new RangeError("Quantity must be more than 0");
  const basis = isRateBasis(rate.basis) ? rate.basis : "PER_SHIPMENT";
  const label = `${rate.carrierName ? `${rate.carrierName} ` : ""}freight, ${rate.equipment} (${BASIS_LABELS[basis]})`;
  const raw = amount(quantity, rate.buyAmount);
  const minimumApplied = rate.minAmount > 0 && raw < rate.minAmount;
  const lines: CostLine[] = minimumApplied ? [{ description: `${label}, minimum charge`, quantity: 1, unitCost: rate.minAmount }] : [{ description: label, quantity, unitCost: rate.buyAmount }];
  const freight = minimumApplied ? rate.minAmount : raw;
  let surcharges = 0;
  for (const c of chargesOf(rate.charges)) {
    const q = c.per === "SHIPMENT" ? 1 : quantity;
    lines.push({ description: c.name, quantity: q, unitCost: c.amount });
    surcharges += amount(q, c.amount);
  }
  const total = freight + surcharges;
  if (total > MAX_MINOR) throw new RangeError("That comes to too large an amount.");
  return { lines, freight, surcharges, total, minimumApplied };
}

/** Sell price from cost with a markup in basis points (1500 = +15%). Rounded to a whole minor unit. */
export const sellFromCost = (cost: number, markupBp: number) => Math.round((cost * (10_000 + markupBp)) / 10_000);

/** Quote lines for a rate: each cost line keeps its cost and gets a marked-up price. */
export function quoteLinesFromRate(rate: RateLike, quantity: number, markupBp: number): BillLine[] {
  return rateCost(rate, quantity).lines.map((l) => ({ description: l.description, quantity: l.quantity, unitCost: l.unitCost, unitPrice: sellFromCost(l.unitCost, markupBp) }));
}

/** Sell total of those lines, the same way computeTotals adds them up. */
export const sellTotal = (lines: readonly BillLine[]) => lines.reduce((n, l) => n + Math.round(l.quantity * l.unitPrice), 0);

/** Valid on a "YYYY-MM-DD" day: either end may be open. */
export function validOn(rate: { validFrom: Date | null; validTo: Date | null }, day: string): boolean {
  const d = new Date(`${day}T00:00:00.000Z`).getTime();
  if (rate.validFrom && rate.validFrom.getTime() > d) return false;
  if (rate.validTo && rate.validTo.getTime() < d) return false;
  return true;
}

/** Days until the rate stops being valid (0 = last day today), or null when open-ended. */
export function daysLeft(rate: { validTo: Date | null }, day: string): number | null {
  if (!rate.validTo) return null;
  return Math.round((rate.validTo.getTime() - new Date(`${day}T00:00:00.000Z`).getTime()) / 86_400_000);
}

/** Air freight is charged on the greater of real weight and volume weight (1 CBM = 167 kg, IATA 6000 cm³/kg). */
export const airChargeable = (kg: number, cbm: number) => Math.max(kg, Math.round(cbm * 166.667 * 10) / 10);

/** Ocean LCL is charged on weight-or-measure: 1 tonne = 1 CBM, minimum 1. */
export const lclRevenueTons = (kg: number, cbm: number) => Math.max(1, Math.round(Math.max(kg / 1000, cbm) * 100) / 100);

/** The billable quantity for a basis from what a customer typically knows about the cargo. */
export function billableQuantity(basis: RateBasis, cargo: { containers?: number; kg?: number; cbm?: number; pallets?: number; trucks?: number }, mode: ShipmentMode): number | null {
  const kg = cargo.kg ?? 0;
  const cbm = cargo.cbm ?? 0;
  switch (basis) {
    case "PER_CONTAINER":
      return cargo.containers && cargo.containers > 0 ? cargo.containers : null;
    case "PER_KG":
      if (kg <= 0 && cbm <= 0) return null;
      return mode === "AIR" ? airChargeable(kg, cbm) : kg;
    case "PER_CBM":
      if (kg <= 0 && cbm <= 0) return null;
      return mode === "OCEAN" ? lclRevenueTons(kg, cbm) : cbm;
    case "PER_PALLET":
      return cargo.pallets && cargo.pallets > 0 ? cargo.pallets : null;
    case "PER_TRUCK":
      return cargo.trucks && cargo.trucks > 0 ? cargo.trucks : 1;
    case "PER_SHIPMENT":
      return 1;
  }
}

/** For matching places loosely: "Nhava Sheva (INNSA)" and "nhava sheva" meet. */
export const placeKey = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** A rate's place matches a search when either contains the other after normalising, or a UN/LOCODE in brackets matches. */
export function placeMatches(ratePlace: string, wanted: string): boolean {
  const w = placeKey(wanted);
  if (!w) return true;
  const r = placeKey(ratePlace);
  if (r.includes(w) || (r && w.includes(r))) return true;
  const code = (s: string) => s.match(/\(([A-Z]{5})\)/i)?.[1]?.toUpperCase();
  const rc = code(ratePlace);
  return Boolean(rc && (rc === code(wanted) || rc === wanted.trim().toUpperCase()));
}
