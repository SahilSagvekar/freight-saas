import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { SHIPMENT_STATUSES } from "@/lib/shipment";
import { limitOf, shipmentJson, withApi } from "@/server/api";

export const dynamic = "force-dynamic";

/** GET /api/v1/shipments?status=IN_TRANSIT&limit=50 — newest first. */
export async function GET(request: Request) {
  return withApi(request, async (c) => {
    const url = new URL(request.url);
    const status = url.searchParams.get("status")?.toUpperCase();
    const rows = await withTenant(c.tenantId, (tx) => tx.shipment.findMany({ where: { status: status && (SHIPMENT_STATUSES as readonly string[]).includes(status) ? status : undefined }, orderBy: { createdAt: "desc" }, take: limitOf(url) }));
    return NextResponse.json({ data: rows.map(shipmentJson) });
  });
}
