import { NextResponse, type NextRequest } from "next/server";
import { withTenant } from "@/db";
import { requireAuth } from "@/server/auth";
import { PdfError, renderPdf } from "@/server/pdf";
import { formatFreightInvoiceNo, formatQuoteNo, formatShipmentNo } from "@/server/shared";
import { throttle } from "@/server/throttle";

/** Which documents can be downloaded, the print page each one is, and what its file is called. Nothing else is reachable. */
const DOCS = {
  quote: { path: (id: string) => `/app/quotes/${id}`, kind: "quote" },
  invoice: { path: (id: string) => `/app/invoices/${id}`, kind: "invoice" },
  bol: { path: (id: string) => `/app/shipments/${id}/bol`, kind: "shipment", name: "bill-of-lading" },
  "packing-list": { path: (id: string) => `/app/shipments/${id}/packing-list`, kind: "shipment", name: "packing-list" },
  "commercial-invoice": { path: (id: string) => `/app/shipments/${id}/invoice`, kind: "shipment", name: "commercial-invoice" },
  labels: { path: (id: string) => `/app/shipments/${id}/labels`, kind: "shipment", name: "labels" },
  receipt: { path: (id: string) => `/app/warehouse/${id}/print`, kind: "receipt", name: "warehouse-receipt" },
} as const;
type DocKey = keyof typeof DOCS;

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireAuth();
  const doc = request.nextUrl.searchParams.get("doc") ?? "";
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!(doc in DOCS) || !/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const spec = DOCS[doc as DocKey];

  // Rendering is heavy; keep one workspace from tying the server up.
  if (!(await throttle(`pdf:${auth.tenantId}`, 60, 10 * 60_000)).allowed) return new NextResponse("Too many PDF downloads. Try again in a few minutes.", { status: 429 });

  const number = await withTenant(auth.tenantId, async (tx) => {
    if (spec.kind === "quote") return (await tx.quote.findUnique({ where: { id }, select: { quoteNo: true } }).then((r) => r && formatQuoteNo(r.quoteNo))) ?? null;
    if (spec.kind === "invoice") return (await tx.freightInvoice.findUnique({ where: { id }, select: { invoiceNo: true } }).then((r) => r && formatFreightInvoiceNo(r.invoiceNo))) ?? null;
    if (spec.kind === "receipt") return (await tx.warehouseReceipt.findUnique({ where: { id }, select: { receiptNo: true } }).then((r) => r && `WR-${String(r.receiptNo).padStart(5, "0")}`)) ?? null;
    return (await tx.shipment.findUnique({ where: { id }, select: { shipmentNo: true } }).then((r) => r && formatShipmentNo(r.shipmentNo))) ?? null;
  });
  if (!number) return new NextResponse("Not found", { status: 404 });

  try {
    const pdf = await renderPdf(spec.path(id), request.headers.get("cookie") ?? "");
    if (!pdf) return new NextResponse("You can't download that document.", { status: 403 });
    const file = `${"name" in spec ? `${spec.name}-` : ""}${number}.pdf`.toLowerCase();
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof PdfError) return new NextResponse(e.message, { status: 503 });
    console.error("pdf failed", e);
    return new NextResponse("The PDF couldn't be made. Try again, or use Print and choose Save as PDF.", { status: 500 });
  }
}
