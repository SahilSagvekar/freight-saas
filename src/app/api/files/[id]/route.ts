import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { downloadHeaders } from "@/lib/shipment-files";
import { isUuid } from "@/server/api";
import { requirePermission } from "@/server/auth";
import { getFile } from "@/server/storage";

export const dynamic = "force-dynamic";

/** Staff download. Row-level security decides: another workspace's or office's file is simply not found. */
export async function GET(_request: Request, { params }: RouteContext<"/api/files/[id]">) {
  const auth = await requirePermission("booking.view");
  const { id } = await params;
  const f = isUuid(id) ? await withTenant(auth, (tx) => tx.shipmentFile.findUnique({ where: { id } })) : null;
  const bytes = f && (await getFile(f.storageKey));
  if (!f || !bytes) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { headers: downloadHeaders(f.name, f.mimeType, bytes.length) });
}
