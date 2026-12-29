import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { downloadHeaders } from "@/lib/shipment-files";
import { isUuid } from "@/server/api";
import { getPortalAuth, loadPortalOperator, portalShipment } from "@/server/portal";
import { getFile } from "@/server/storage";

export const dynamic = "force-dynamic";

/** Customer download: only files the portal shows them, on shipments they can see. */
export async function GET(_request: Request, { params }: RouteContext<"/portal/[slug]/files/[id]">) {
  const { slug, id } = await params;
  const op = await loadPortalOperator(slug);
  const me = op && (await getPortalAuth(op.id));
  if (!op || !me) return new NextResponse("Please sign in again.", { status: 401 });
  const f = isUuid(id)
    ? await withTenant(op.id, async (tx) => {
        const row = await tx.shipmentFile.findUnique({ where: { id }, select: { shipmentId: true } });
        return row ? ((await portalShipment(tx, me.email, row.shipmentId))?.files.find((x) => x.id === id) ?? null) : null;
      })
    : null;
  const bytes = f && (await getFile(f.storageKey));
  if (!f || !bytes) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { headers: downloadHeaders(f.name, f.mimeType, bytes.length) });
}
