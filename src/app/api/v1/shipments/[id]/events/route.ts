import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { shipmentEventSchema } from "@/lib/schemas";
import { apiError, isUuid, withApi } from "@/server/api";
import { pushShipmentEvent } from "@/server/shipments";

export const dynamic = "force-dynamic";

/** POST /api/v1/shipments/:id/events {status?, location?, note?} — tracking updates from any airline, trucker or tracking service. */
export async function POST(request: Request, { params }: RouteContext<"/api/v1/shipments/[id]/events">) {
  return withApi(request, async (c) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError(404, "not_found", "No such shipment.");
    const body = shipmentEventSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return apiError(400, "bad_request", body.error.issues[0]?.message ?? "Check the body.");
    const res = await withTenant(c.tenantId, (tx) => pushShipmentEvent(tx, { tenantId: c.tenantId, actorId: null }, id, body.data));
    if (!res.ok) return res.notFound ? apiError(404, "not_found", res.error) : apiError(409, "conflict", res.error);
    return NextResponse.json({ data: { shipment_id: id, status: res.status } }, { status: 201 });
  });
}
