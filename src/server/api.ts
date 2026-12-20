import { NextResponse } from "next/server";
import { authenticateApiKey, type ApiCaller } from "./api-keys";

/** JSON in the same shape for every error, so clients need one error handler. */
export const apiError = (status: number, code: string, message: string, headers?: Record<string, string>) => NextResponse.json({ error: { code, message } }, { status, headers });

export async function withApi(request: Request, handler: (caller: ApiCaller) => Promise<Response>): Promise<Response> {
  const auth = await authenticateApiKey(request.headers.get("authorization"));
  if (!auth.ok) return apiError(auth.status, auth.code, auth.message, auth.retryAfter ? { "retry-after": String(auth.retryAfter) } : undefined);
  try {
    return await handler(auth.caller);
  } catch (e) {
    console.error("api error", e);
    return apiError(500, "server_error", "Something went wrong on our side.");
  }
}

export const isUuid = (v: string | null | undefined): v is string => Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
export const limitOf = (url: URL, max = 100) => Math.min(max, Math.max(1, Number(url.searchParams.get("limit")) || 50));
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const shipmentJson = (s: { id: string; shipmentNo: number; mode: string; status: string; origin: string; destination: string; customerRef: string | null; carrier: string | null; vesselOrFlight: string | null; voyageNo: string | null; masterNo: string | null; houseNo: string | null; containerNo: string | null; etd: Date | null; eta: Date | null; goods: string; createdAt: Date; updatedAt: Date }) => ({
  id: s.id, number: `SH-${String(s.shipmentNo).padStart(5, "0")}`, mode: s.mode, status: s.status, origin: s.origin, destination: s.destination, customer_ref: s.customerRef,
  carrier: s.carrier, vessel_or_flight: s.vesselOrFlight, voyage_no: s.voyageNo, master_no: s.masterNo, house_no: s.houseNo, container_no: s.containerNo, etd: day(s.etd), eta: day(s.eta), goods: s.goods,
  created_at: s.createdAt.toISOString(), updated_at: s.updatedAt.toISOString(),
});

/** Quotes and invoices: customer-facing numbers only. Costs and margins never leave through the API. */
export const quoteJson = (q: { id: string; quoteNo: number; status: string; mode: string; origin: string; destination: string; customerName: string; customerCompany: string | null; customerEmail: string | null; currency: string; subtotal: number; taxTotal: number; total: number; validUntil: Date | null; createdAt: Date }) => ({
  id: q.id, number: `Q-${String(q.quoteNo).padStart(5, "0")}`, status: q.status, mode: q.mode, origin: q.origin, destination: q.destination,
  customer: { name: q.customerName, company: q.customerCompany, email: q.customerEmail }, currency: q.currency, subtotal_minor: q.subtotal, tax_minor: q.taxTotal, total_minor: q.total, valid_until: day(q.validUntil), created_at: q.createdAt.toISOString(),
});

export const invoiceJson = (i: { id: string; invoiceNo: number; status: string; reference: string | null; customerName: string; customerCompany: string | null; customerEmail: string | null; currency: string; subtotal: number; taxTotal: number; total: number; issuedOn: Date; dueOn: Date; paidOn: Date | null; shipmentId: string | null }) => ({
  id: i.id, number: `FI-${String(i.invoiceNo).padStart(5, "0")}`, status: i.status, reference: i.reference, customer: { name: i.customerName, company: i.customerCompany, email: i.customerEmail },
  currency: i.currency, subtotal_minor: i.subtotal, tax_minor: i.taxTotal, total_minor: i.total, issued_on: day(i.issuedOn), due_on: day(i.dueOn), paid_on: day(i.paidOn), shipment_id: i.shipmentId,
});
