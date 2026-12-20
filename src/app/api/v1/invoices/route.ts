import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { INVOICE_STATUSES } from "@/lib/freight-billing";
import { invoiceJson, limitOf, withApi } from "@/server/api";

export const dynamic = "force-dynamic";

/** GET /api/v1/invoices?status=UNPAID — for syncing to accounting. */
export async function GET(request: Request) {
  return withApi(request, async (c) => {
    const url = new URL(request.url);
    const status = url.searchParams.get("status")?.toUpperCase();
    const rows = await withTenant(c.tenantId, (tx) => tx.freightInvoice.findMany({ where: { status: status && (INVOICE_STATUSES as readonly string[]).includes(status) ? status : undefined }, orderBy: { issuedOn: "desc" }, take: limitOf(url) }));
    return NextResponse.json({ data: rows.map(invoiceJson) });
  });
}
