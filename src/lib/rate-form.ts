import { fromMinor, toMinor } from "./money";
import { chargesOf, DEFAULT_BASIS, type RateBasis } from "./rates";
import { dayString, isShipmentMode } from "./shipment";
import { parseNumber } from "./shipment-form";

export type ChargeForm = { key: number; name: string; amount: string; per: "UNIT" | "SHIPMENT" };
export type RateForm = {
  carrierId: string;
  mode: string;
  origin: string;
  destination: string;
  equipment: string;
  basis: RateBasis | "";
  buyAmount: string;
  minAmount: string;
  charges: ChargeForm[];
  transitDays: string;
  validFrom: string;
  validTo: string;
  notes: string;
};

export const emptyRateForm = (d: Partial<RateForm> = {}): RateForm => ({
  carrierId: "", mode: "", origin: "", destination: "", equipment: "", basis: "", buyAmount: "", minAmount: "", charges: [], transitDays: "", validFrom: "", validTo: "", notes: "", ...d,
});

export function toRatePayload(f: RateForm, currency: string) {
  const errors: Record<string, string> = {};
  const money = (v: string, key: string, label: string, required: boolean) => {
    if (v.trim() === "") {
      if (required) errors[key] = `Enter the ${label}`;
      return 0;
    }
    const m = toMinor(v, currency);
    if (m === null) errors[key] = `Enter the ${label} like 1250 or 12.50`;
    return m ?? 0;
  };
  const buyAmount = money(f.buyAmount, "buyAmount", "rate", true);
  const minAmount = money(f.minAmount, "minAmount", "minimum", false);
  const charges = f.charges.map((c, i) => ({ name: c.name, amount: money(c.amount, `charges.${i}.amount`, "surcharge", true), per: c.per }));
  const transit = parseNumber(f.transitDays);
  if (Number.isNaN(transit)) errors.transitDays = "Enter whole days";
  const basis = f.basis || (isShipmentMode(f.mode) ? DEFAULT_BASIS[f.mode] : "");
  return {
    errors,
    payload: {
      carrierId: f.carrierId || null,
      mode: f.mode,
      origin: f.origin,
      destination: f.destination,
      equipment: f.equipment,
      basis,
      currency,
      buyAmount,
      minAmount,
      charges,
      transitDays: transit === null || Number.isNaN(transit) ? null : Math.round(transit),
      validFrom: f.validFrom,
      validTo: f.validTo,
      notes: f.notes,
    },
  };
}

type StoredRate = { carrierId: string | null; mode: string; origin: string; destination: string; equipment: string; basis: string; currency: string; buyAmount: number; minAmount: number; charges: unknown; transitDays: number | null; validFrom: Date | null; validTo: Date | null; notes: string | null };

export function rateFormFrom(r: StoredRate): RateForm {
  return emptyRateForm({
    carrierId: r.carrierId ?? "",
    mode: r.mode,
    origin: r.origin,
    destination: r.destination,
    equipment: r.equipment,
    basis: r.basis as RateBasis,
    buyAmount: fromMinor(r.buyAmount, r.currency),
    minAmount: r.minAmount ? fromMinor(r.minAmount, r.currency) : "",
    charges: chargesOf(r.charges).map((c, i) => ({ key: i + 1, name: c.name, amount: fromMinor(c.amount, r.currency), per: c.per })),
    transitDays: r.transitDays == null ? "" : String(r.transitDays),
    validFrom: dayString(r.validFrom),
    validTo: dayString(r.validTo),
    notes: r.notes ?? "",
  });
}
