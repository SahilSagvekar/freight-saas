import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { inquirySchema } from "@/lib/schemas";
import { apiError, withApi } from "@/server/api";
import { createInquiry, notifyInquiry } from "@/server/inquiries";
import { formatInquiryNo } from "@/server/shared";

export const dynamic = "force-dynamic";

/** POST /api/v1/inquiries — a quote request from your own site or system. Same fields as the website form. */
export async function POST(request: Request) {
  return withApi(request, async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return apiError(400, "bad_request", "Send a JSON body.");
    }
    const parsed = inquirySchema.safeParse({ ...body, weightKg: body.weight_kg ?? body.weightKg, readyOn: body.ready_on ?? body.readyOn });
    if (!parsed.success) return apiError(422, "invalid", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const row = await withTenant(c.tenantId, (tx) => createInquiry(tx, { tenantId: c.tenantId, actorId: null, source: "API" }, parsed.data));
    if (body.notify !== false) void notifyInquiry(c.tenantId, row.id);
    return NextResponse.json({ data: { id: row.id, number: formatInquiryNo(row.inquiryNo), status: row.status } }, { status: 201 });
  });
}
