import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { chargesOf } from "@/lib/rates";
import { localDateString } from "@/lib/tz";
import { limitOf, withApi } from "@/server/api";
import { searchRates } from "@/server/rates";

export const dynamic = "force-dynamic";

/** GET /api/v1/rates?mode=OCEAN&origin=...&destination=...&equipment=40HC — your buy rates (internal use only: keep the key private). */
export async function GET(request: Request) {
  return withApi(request, async (c) => {
    const url = new URL(request.url);
    const q = url.searchParams;
    const rows = await withTenant(c.tenantId, (tx) => searchRates(tx, { mode: q.get("mode")?.toUpperCase() || undefined, origin: q.get("origin") ?? undefined, destination: q.get("destination") ?? undefined, equipment: q.get("equipment") ?? undefined, on: q.get("include_expired") === "1" ? undefined : localDateString(new Date(), c.timeZone), limit: limitOf(url, 500) }));
    return NextResponse.json({
      data: rows.map((r) => ({ id: r.id, carrier: r.carrier?.name ?? null, mode: r.mode, origin: r.origin, destination: r.destination, equipment: r.equipment, basis: r.basis, currency: r.currency, buy_minor: r.buyAmount, minimum_minor: r.minAmount, surcharges: chargesOf(r.charges).map((x) => ({ name: x.name, amount_minor: x.amount, per: x.per })), transit_days: r.transitDays, valid_from: r.validFrom?.toISOString().slice(0, 10) ?? null, valid_to: r.validTo?.toISOString().slice(0, 10) ?? null, source: r.source })),
    });
  });
}
