/**
 * Rate sheets: turning a carrier's spreadsheet (or what an AI read from one) into rate rows staff can check.
 * Pure, so the same rules run in tests and on the server.
 */
import { toMinor } from "./money";
import { DEFAULT_BASIS, isRateBasis, type RateBasis, type RateCharge } from "./rates";
import { rateSchema, type RateInput } from "./schemas";
import { isShipmentMode, type ShipmentMode } from "./shipment";

/** A row as read from the sheet, before staff import it. `errors` empty means it can be imported as it stands. */
export type SheetRow = { carrierName: string | null; rate: RateInput; errors: string[] };

/** The header of the template people can download. Extra columns named "Surcharge: <name>" (per unit) or "Per shipment: <name>" are read as surcharges. */
export const TEMPLATE_HEADERS = ["Carrier", "Mode", "Origin", "Destination", "Equipment", "Basis", "Currency", "Rate", "Minimum", "Transit days", "Valid from", "Valid to", "Notes", "Surcharge: BAF", "Per shipment: Documentation"] as const;
export const TEMPLATE_EXAMPLE = ["Maersk", "OCEAN", "Nhava Sheva (INNSA)", "Jebel Ali (AEJEA)", "40HC", "PER_CONTAINER", "USD", "1250", "", "6", "2026-01-01", "2026-03-31", "Free time 7 days", "150", "45"];

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9:]+/g, " ").trim();
const ALIASES: Record<string, string[]> = {
  carrier: ["carrier", "line", "shipping line", "airline", "vendor", "agent"],
  mode: ["mode", "transport mode"],
  origin: ["origin", "pol", "from", "port of loading", "origin port", "airport of departure"],
  destination: ["destination", "pod", "to", "port of discharge", "destination port", "airport of destination"],
  equipment: ["equipment", "container", "container type", "service", "equipment type"],
  basis: ["basis", "per", "unit", "charged per"],
  currency: ["currency", "cur", "ccy"],
  rate: ["rate", "price", "amount", "ocean freight", "freight", "buy rate", "buy"],
  minimum: ["minimum", "min", "min charge", "minimum charge"],
  transit: ["transit days", "transit", "transit time", "tt"],
  validFrom: ["valid from", "effective", "effective from", "from date", "start"],
  validTo: ["valid to", "valid until", "expiry", "expires", "to date", "end", "validity"],
  notes: ["notes", "remarks", "comment", "comments"],
};

/** Where each known column is, or null when the header isn't one we recognise well enough to read without AI. */
export function templateColumns(header: readonly string[]): Record<string, number> | null {
  const cols: Record<string, number> = {};
  header.forEach((h, i) => {
    const n = norm(h);
    for (const [key, names] of Object.entries(ALIASES)) if (cols[key] === undefined && names.includes(n)) cols[key] = i;
  });
  const required = ["origin", "destination", "rate"];
  return required.every((k) => cols[k] !== undefined) ? cols : null;
}

const BASIS_WORDS: Record<string, RateBasis> = {
  per_container: "PER_CONTAINER", container: "PER_CONTAINER", cntr: "PER_CONTAINER", teu: "PER_CONTAINER", box: "PER_CONTAINER",
  per_cbm: "PER_CBM", cbm: "PER_CBM", "w/m": "PER_CBM", wm: "PER_CBM", rt: "PER_CBM", "revenue ton": "PER_CBM",
  per_kg: "PER_KG", kg: "PER_KG", kgs: "PER_KG", "chargeable kg": "PER_KG",
  per_shipment: "PER_SHIPMENT", shipment: "PER_SHIPMENT", "per bl": "PER_SHIPMENT", bl: "PER_SHIPMENT", lumpsum: "PER_SHIPMENT", "lump sum": "PER_SHIPMENT",
  per_truck: "PER_TRUCK", truck: "PER_TRUCK", ftl: "PER_TRUCK", trip: "PER_TRUCK",
  per_pallet: "PER_PALLET", pallet: "PER_PALLET", plt: "PER_PALLET",
};

export function readBasis(value: string, mode: ShipmentMode, equipment: string): RateBasis {
  const v = value.trim();
  if (isRateBasis(v.toUpperCase())) return v.toUpperCase() as RateBasis;
  const w = v.toLowerCase().replace(/^per\s+/, "per_").replace(/\s+/g, " ");
  if (BASIS_WORDS[w]) return BASIS_WORDS[w]!;
  if (BASIS_WORDS[w.replace(/^per_/, "")]) return BASIS_WORDS[w.replace(/^per_/, "")]!;
  if (mode === "OCEAN" && /lcl/i.test(equipment)) return "PER_CBM";
  return DEFAULT_BASIS[mode];
}

export function readMode(value: string, fallback: ShipmentMode | null, equipment: string): ShipmentMode | null {
  const v = value.trim().toUpperCase();
  if (isShipmentMode(v)) return v;
  if (/^(SEA|FCL|LCL|OCEAN FREIGHT)$/.test(v)) return "OCEAN";
  if (/^(AIR FREIGHT|AIRFREIGHT)$/.test(v)) return "AIR";
  if (/^(ROAD|TRUCK|TRUCKING|FTL|LTL|LAND)$/.test(v)) return "GROUND";
  if (/^(20|40|45)/.test(equipment.trim()) || /lcl/i.test(equipment)) return "OCEAN";
  return fallback;
}

/** "31/03/2026", "2026-03-31", "31-Mar-2026", an Excel serial number or a Date → "2026-03-31", or "" when unreadable. */
export function readDay(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const v = String(value ?? "").trim();
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  const dmy = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (dmy) {
    const y = dmy[3]!.length === 2 ? `20${dmy[3]}` : dmy[3]!;
    return `${y}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
  }
  const parsed = new Date(`${v} UTC`);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

/** Numbers as people type them in sheets: "1,250.00", "USD 1250", "1 250". */
export function readAmount(value: unknown): string {
  const v = String(value ?? "").replace(/[^\d.,-]/g, "");
  if (!v) return "";
  // "1.250,00" (European) → "1250.00"
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v)) return v.replace(/\./g, "").replace(",", ".");
  return v.replace(/,/g, "");
}

type Loose = {
  carrier?: unknown; mode?: unknown; origin?: unknown; destination?: unknown; equipment?: unknown; basis?: unknown; currency?: unknown;
  rate?: unknown; minimum?: unknown; transitDays?: unknown; validFrom?: unknown; validTo?: unknown; notes?: unknown;
  charges?: { name?: unknown; amount?: unknown; per?: unknown }[];
};

/** One loosely-typed row (from the template or from the AI) to a checked SheetRow. Decimal amounts become minor units. */
export function toSheetRow(raw: Loose, defaults: { currency: string; mode: ShipmentMode | null; carrierName: string | null }): SheetRow {
  const s = (v: unknown) => (v == null ? "" : String(v).trim());
  const equipment = s(raw.equipment) || "General";
  const mode = readMode(s(raw.mode), defaults.mode, equipment);
  const currency = (s(raw.currency).toUpperCase().match(/[A-Z]{3}/)?.[0] ?? defaults.currency).toUpperCase();
  const errors: string[] = [];
  const money = (v: unknown, label: string, required: boolean) => {
    const text = readAmount(v);
    if (!text) {
      if (required) errors.push(`No ${label}`);
      return 0;
    }
    const m = toMinor(text, currency);
    if (m === null) errors.push(`Can't read ${label} "${s(v)}"`);
    return m ?? 0;
  };
  const charges: RateCharge[] = (raw.charges ?? []).flatMap((c) => {
    const name = s(c.name);
    const amt = readAmount(c.amount);
    if (!name || !amt) return [];
    const minor = toMinor(amt, currency);
    if (minor === null) return [];
    return [{ name: name.slice(0, 80), amount: minor, per: s(c.per).toUpperCase() === "SHIPMENT" ? ("SHIPMENT" as const) : ("UNIT" as const) }];
  });
  const transit = Number(s(raw.transitDays).replace(/[^\d.]/g, ""));
  const candidate = {
    carrierId: null,
    mode: mode ?? "",
    origin: s(raw.origin),
    destination: s(raw.destination),
    equipment: equipment.slice(0, 60),
    basis: mode ? readBasis(s(raw.basis), mode, equipment) : "PER_SHIPMENT",
    currency,
    buyAmount: money(raw.rate, "rate", true),
    minAmount: money(raw.minimum, "minimum", false),
    charges,
    transitDays: s(raw.transitDays) && Number.isFinite(transit) ? Math.round(transit) : null,
    validFrom: readDay(raw.validFrom),
    validTo: readDay(raw.validTo),
    notes: s(raw.notes).slice(0, 1000),
  };
  if (!mode) errors.push("Mode unknown (ocean, air or road)");
  const parsed = rateSchema.safeParse(candidate);
  if (!parsed.success) for (const i of parsed.error.issues) if (!errors.includes(i.message)) errors.push(i.message);
  return { carrierName: s(raw.carrier) || defaults.carrierName, rate: (parsed.success ? parsed.data : candidate) as RateInput, errors };
}

/** Reads a sheet laid out like the template (or close to it). Null when the header isn't recognised: the AI should read it. */
export function parseTemplateRows(rows: readonly (readonly string[])[], defaults: { currency: string; mode: ShipmentMode | null; carrierName: string | null }): SheetRow[] | null {
  const headerAt = rows.findIndex((r) => templateColumns(r) !== null);
  if (headerAt < 0 || headerAt > 10) return null;
  const header = rows[headerAt]!;
  const cols = templateColumns(header)!;
  const chargeCols = header.flatMap((h, i) => {
    const m = h.match(/^\s*(surcharge|per shipment)\s*:\s*(.+)$/i);
    return m ? [{ i, name: m[2]!.trim(), per: m[1]!.toLowerCase() === "per shipment" ? "SHIPMENT" : "UNIT" }] : [];
  });
  const at = (r: readonly string[], key: string) => (cols[key] === undefined ? "" : (r[cols[key]!] ?? ""));
  return rows
    .slice(headerAt + 1)
    .filter((r) => r.some((c) => c.trim() !== ""))
    .map((r) =>
      toSheetRow(
        {
          carrier: at(r, "carrier"), mode: at(r, "mode"), origin: at(r, "origin"), destination: at(r, "destination"), equipment: at(r, "equipment"), basis: at(r, "basis"),
          currency: at(r, "currency"), rate: at(r, "rate"), minimum: at(r, "minimum"), transitDays: at(r, "transit"), validFrom: at(r, "validFrom"), validTo: at(r, "validTo"), notes: at(r, "notes"),
          charges: chargeCols.map((c) => ({ name: c.name, amount: r[c.i] ?? "", per: c.per })),
        },
        defaults,
      ),
    );
}

/** The instructions and JSON shape given to the AI. Kept here so tests and both providers share one definition. */
export const AI_SHEET_SCHEMA = {
  type: "object",
  properties: {
    rates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          carrier: { type: "string", description: "Carrier, airline or agent name, if stated" },
          mode: { type: "string", enum: ["OCEAN", "AIR", "GROUND"] },
          origin: { type: "string", description: "Origin port/airport/city, with UN/LOCODE in brackets if given, e.g. Nhava Sheva (INNSA)" },
          destination: { type: "string" },
          equipment: { type: "string", description: "20GP, 40GP, 40HC, 45HC, 20RF, 40RF, LCL, General cargo, FTL ..." },
          basis: { type: "string", enum: ["PER_CONTAINER", "PER_CBM", "PER_KG", "PER_SHIPMENT", "PER_TRUCK", "PER_PALLET"] },
          currency: { type: "string", description: "ISO 4217 code, e.g. USD" },
          rate: { type: "number", description: "Base freight per basis unit, as a decimal number, e.g. 1250.5" },
          minimum: { type: "number", description: "Minimum charge, if any" },
          transitDays: { type: "number" },
          validFrom: { type: "string", description: "YYYY-MM-DD" },
          validTo: { type: "string", description: "YYYY-MM-DD" },
          notes: { type: "string", description: "Free time, routing, conditions, short" },
          charges: {
            type: "array",
            items: { type: "object", properties: { name: { type: "string" }, amount: { type: "number" }, per: { type: "string", enum: ["UNIT", "SHIPMENT"] } }, required: ["name", "amount", "per"] },
          },
        },
        required: ["origin", "destination", "rate"],
      },
    },
    warnings: { type: "array", items: { type: "string" }, description: "Anything ambiguous or skipped, one short sentence each" },
  },
  required: ["rates", "warnings"],
} as const;

export const AI_SHEET_PROMPT = `You read freight carrier rate sheets for a freight forwarder.
Extract every buy rate in the sheet as one entry per lane (origin → destination) and equipment type.
- If a row lists several container types in columns (e.g. 20GP / 40GP / 40HC), output one entry per container type.
- Surcharges listed per container go in "charges" with per "UNIT"; per bill of lading / per shipment fees use per "SHIPMENT".
- Use the sheet's validity dates when given. Dates as YYYY-MM-DD.
- Never invent numbers. If a value is missing, leave it out. Put anything unclear in "warnings".
- Amounts are plain decimal numbers in the sheet's currency (no symbols, no thousands separators).`;

/** Reads the AI's answer (already JSON-parsed) into rows, tolerating missing pieces. */
export function rowsFromAi(json: unknown, defaults: { currency: string; mode: ShipmentMode | null; carrierName: string | null }): { rows: SheetRow[]; warnings: string[] } {
  const o = (json ?? {}) as { rates?: unknown; warnings?: unknown };
  const rates = Array.isArray(o.rates) ? (o.rates as Loose[]) : [];
  const warnings = Array.isArray(o.warnings) ? o.warnings.filter((w): w is string => typeof w === "string").slice(0, 50) : [];
  return { rows: rates.slice(0, 2000).map((r) => toSheetRow(r ?? {}, defaults)), warnings };
}
