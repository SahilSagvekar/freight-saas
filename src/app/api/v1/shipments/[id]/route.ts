import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { trackingCode } from "@/lib/tracking-code";
import { apiError, isUuid, shipmentJson, withApi } from "@/server/api";
import { appBaseUrl } from "@/server/base-url";

export const dynamic = "force-dynamic";

/** GET /api/v1/shipments/:id — with status history and the customer tracking link. */
export async function GET(request: Request, { params }: RouteContext<"/api/v1/shipments/[id]">) {
  return withApi(request, async (c) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError(404, "not_found", "No such shipment.");
    const s = await withTenant(c.tenantId, (tx) => tx.shipment.findUnique({ where: { id }, include: { events: { orderBy: { createdAt: "asc" } } } }));
    if (!s) return apiError(404, "not_found", "No such shipment.");
    return NextResponse.json({
      data: {
        ...shipmentJson(s),
        tracking_url: `${await appBaseUrl()}/track/${trackingCode(s.id)}`,
        events: s.events.map((e) => ({ status: e.status, location: e.location, note: e.note, at: e.createdAt.toISOString() })),
      },
    });
  });
}
