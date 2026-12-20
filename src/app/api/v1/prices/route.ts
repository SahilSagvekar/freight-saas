import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { isShipmentMode } from "@/lib/shipment";
import { localDateString } from "@/lib/tz";
import { apiError, withApi } from "@/server/api";
import { customerEstimates } from "@/server/pricing";

export const dynamic = "force-dynamic";

const num = (v: string | null) => (v && Number(v) > 0 ? Number(v) : undefined);

/** GET /api/v1/prices?mode=OCEAN&origin=...&destination=...&containers=2 — sell prices at your markup, for your own website. */
export async function GET(request: Request) {
  return withApi(request, async (c) => {
    const q = new URL(request.url).searchParams;
    const mode = q.get("mode")?.toUpperCase();
    if (!isShipmentMode(mode) || !q.get("origin") || !q.get("destination")) return apiError(400, "bad_request", "mode (OCEAN, AIR or GROUND), origin and destination are required.");
    const rows = await withTenant(c.tenantId, (tx) => customerEstimates(tx, { mode, origin: q.get("origin")!, destination: q.get("destination")!, cargo: { containers: num(q.get("containers")), kg: num(q.get("weight_kg")), cbm: num(q.get("volume_cbm")), pallets: num(q.get("pallets")) }, today: localDateString(new Date(), c.timeZone), limit: 10 }));
    return NextResponse.json({ data: rows.map((r) => ({ service: r.equipment, currency: r.currency, price_minor: r.sell, transit_days: r.transitDays, valid_to: r.validTo ? r.validTo.toISOString().slice(0, 10) : null })) });
  });
}
