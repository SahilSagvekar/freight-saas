import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { QUOTE_STATUSES } from "@/lib/freight-billing";
import { limitOf, quoteJson, withApi } from "@/server/api";

export const dynamic = "force-dynamic";

/** GET /api/v1/quotes?status=SENT&email=customer@x.com */
export async function GET(request: Request) {
  return withApi(request, async (c) => {
    const url = new URL(request.url);
    const status = url.searchParams.get("status")?.toUpperCase();
    const email = url.searchParams.get("email")?.trim().toLowerCase();
    const rows = await withTenant(c.tenantId, (tx) => tx.quote.findMany({ where: { status: status && (QUOTE_STATUSES as readonly string[]).includes(status) ? status : undefined, customerEmail: email || undefined }, orderBy: { createdAt: "desc" }, take: limitOf(url) }));
    return NextResponse.json({ data: rows.map(quoteJson) });
  });
}
