import { toSheetRow, type SheetRow } from "@/lib/rate-sheet";
import type { ShipmentMode } from "@/lib/shipment";

/**
 * Live spot rates from an outside source, through one small HTTP contract so any provider can be plugged in:
 * SeaRates, Freightos/WebCargo, a carrier API, or your own n8n/Zapier flow that calls them.
 *
 *   POST $LIVE_RATES_URL   (Authorization: Bearer $LIVE_RATES_TOKEN)
 *   { "mode": "OCEAN", "origin": "...", "destination": "...", "equipment": "40HC", "containers": 2, "weightKg": 0, "volumeCbm": 0 }
 *   → { "rates": [ { "carrier": "...", "rate": 1250.5, "currency": "USD", "basis": "PER_CONTAINER", "equipment": "40HC",
 *                    "transitDays": 18, "validTo": "2026-03-31", "charges": [ { "name": "BAF", "amount": 120, "per": "UNIT" } ] } ] }
 *
 * Amounts are decimals in the rate's currency. Results are cached for 10 minutes per question, because providers charge per call.
 */
export const liveRatesConfigured = () => Boolean(process.env.LIVE_RATES_URL);
export const liveRatesName = () => process.env.LIVE_RATES_NAME || "Live rates";

export type LiveQuery = { mode: ShipmentMode; origin: string; destination: string; equipment?: string; containers?: number; weightKg?: number; volumeCbm?: number };
export type LiveResult = { rows: SheetRow[]; error: string | null; cached: boolean };

const TTL_MS = 10 * 60_000;
const g = globalThis as unknown as { __liveRates?: Map<string, { at: number; rows: SheetRow[] }> };
const cache = (g.__liveRates ??= new Map());

export async function fetchLiveRates(q: LiveQuery, currency: string, fetcher: typeof fetch = fetch): Promise<LiveResult> {
  const url = process.env.LIVE_RATES_URL;
  if (!url) return { rows: [], error: "Live rates aren't set up on this server.", cached: false };
  const key = JSON.stringify([q.mode, q.origin.trim().toLowerCase(), q.destination.trim().toLowerCase(), q.equipment ?? "", q.containers ?? 0, q.weightKg ?? 0, q.volumeCbm ?? 0]);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return { rows: hit.rows, error: null, cached: true };
  try {
    const res = await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(process.env.LIVE_RATES_TOKEN ? { authorization: `Bearer ${process.env.LIVE_RATES_TOKEN}` } : {}) },
      body: JSON.stringify({ mode: q.mode, origin: q.origin, destination: q.destination, equipment: q.equipment ?? null, containers: q.containers ?? null, weightKg: q.weightKg ?? null, volumeCbm: q.volumeCbm ?? null }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { rows: [], error: `${liveRatesName()} answered with status ${res.status}.`, cached: false };
    const body = (await res.json()) as { rates?: unknown };
    const list = Array.isArray(body.rates) ? body.rates.slice(0, 50) : [];
    const rows = list
      .map((r) => {
        const o = (r ?? {}) as Record<string, unknown>;
        return toSheetRow({ ...o, mode: o.mode ?? q.mode, origin: o.origin ?? q.origin, destination: o.destination ?? q.destination, equipment: o.equipment ?? q.equipment, rate: o.rate ?? o.amount, charges: Array.isArray(o.charges) ? (o.charges as never) : [] }, { currency, mode: q.mode, carrierName: null });
      })
      .filter((r) => r.errors.length === 0);
    cache.set(key, { at: Date.now(), rows });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return { rows, error: null, cached: false };
  } catch (e) {
    console.error("live rates failed", e instanceof Error ? e.message : e);
    return { rows: [], error: `${liveRatesName()} couldn't be reached just now.`, cached: false };
  }
}

export const clearLiveRateCache = () => cache.clear();
