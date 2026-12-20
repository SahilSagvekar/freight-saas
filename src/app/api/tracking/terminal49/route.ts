import { NextResponse } from "next/server";
import { applyTerminal49Notification, verifyTerminal49Signature } from "@/server/tracking";

export const dynamic = "force-dynamic";

/** Terminal49 webhook. Signed with HMAC-SHA256 of the raw body (X-T49-Webhook-Signature). Unsigned or badly signed calls are refused. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyTerminal49Signature(raw, request.headers.get("x-t49-webhook-signature"), process.env.TERMINAL49_WEBHOOK_SECRET)) {
    return new NextResponse("Invalid signature", { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse("Bad JSON", { status: 400 });
  }
  try {
    const res = await applyTerminal49Notification(body as Parameters<typeof applyTerminal49Notification>[0]);
    return NextResponse.json(res);
  } catch (e) {
    console.error("terminal49 webhook failed", e);
    // 500 makes Terminal49 retry later.
    return new NextResponse("Error", { status: 500 });
  }
}
