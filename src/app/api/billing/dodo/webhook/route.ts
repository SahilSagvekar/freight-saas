import { NextResponse } from "next/server";
import { verifyStandardWebhook } from "@/lib/billing";
import { captureException } from "@/lib/monitor";
import { handleDodoEvent, type DodoEvent } from "@/server/billing";

/**
 * Dodo Payments calls this for subscription changes. In Dodo: Developer → Webhooks → add
 * https://YOUR_APP/api/billing/dodo/webhook, subscribe to the subscription.* events, and put its signing secret in
 * DODO_PAYMENTS_WEBHOOK_KEY. Deliveries follow the Standard Webhooks spec.
 */
export async function POST(request: Request) {
  const secret = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
  if (!secret) return new NextResponse("Not configured", { status: 503 });
  const body = await request.text();
  const ok = verifyStandardWebhook(body, { id: request.headers.get("webhook-id"), timestamp: request.headers.get("webhook-timestamp"), signature: request.headers.get("webhook-signature") }, secret);
  if (!ok) return new NextResponse("Bad signature", { status: 401 });

  let event: DodoEvent;
  try {
    event = JSON.parse(body) as DodoEvent;
  } catch {
    return new NextResponse("Bad body", { status: 400 });
  }
  try {
    await handleDodoEvent(event);
  } catch (e) {
    await captureException(e, { route: "/api/billing/dodo/webhook", extra: { type: event.type } });
    return new NextResponse("Handler failed", { status: 500 }); // Dodo retries
  }
  return NextResponse.json({ received: true });
}
