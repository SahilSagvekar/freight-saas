import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { captureException } from "@/lib/monitor";
import { inboundConfigured, receiveEmail } from "@/server/email-intake";

export const dynamic = "force-dynamic";

const schema = z.object({ to: z.string().min(3).max(320), from: z.string().min(3).max(500), subject: z.string().max(1000).default(""), text: z.string().max(200_000).default(""), messageId: z.string().max(1000).optional() });
const digest = (s: string) => createHash("sha256").update(s).digest();

/** Called by the mail service for each email to an inquiry address. See docs/OPERATIONS.md for the Cloudflare worker that does it. */
export async function POST(request: Request) {
  if (!inboundConfigured()) return new NextResponse("Not configured", { status: 503 });
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${process.env.INBOUND_EMAIL_SECRET}`))) return new NextResponse("Unauthorized", { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new NextResponse("Bad body", { status: 400 });
  try {
    const { status } = await receiveEmail(parsed.data);
    return NextResponse.json({ status });
  } catch (e) {
    await captureException(e, { route: "/api/inbound-email" });
    return new NextResponse("Failed", { status: 500 }); // the mail service retries
  }
}
