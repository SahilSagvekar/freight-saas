"use server";

import { headers } from "next/headers";
import { withTenant } from "@/db";
import { inquirySchema } from "@/lib/schemas";
import { loadCalculatorOperator } from "./calculator";
import { createInquiry, notifyInquiry } from "./inquiries";
import { throttle } from "./throttle";

export type CalculatorState = { error?: string; done?: string };

/** "Get my exact quote" from the calculator: becomes an inquiry, with the estimate the visitor saw in the message. */
export async function calculatorInquiryAction(slug: string, _prev: CalculatorState, form: FormData): Promise<CalculatorState> {
  const op = await loadCalculatorOperator(slug);
  if (!op) return { error: "This calculator isn't available right now." };
  if (String(form.get("website") ?? "").trim() !== "") return { done: op.thanks };
  const raw = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const estimate = (raw.estimate ?? "").slice(0, 300);
  const parsed = inquirySchema.safeParse({ ...raw, message: [raw.message, estimate ? `Calculator estimate: ${estimate}` : ""].filter(Boolean).join("\n\n") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!(await throttle(`calc:${op.id}:${ip}`, 5, 60 * 60 * 1000)).allowed) return { error: "Too many requests from this connection. Please try again later." };
  if (!(await throttle(`calc-day:${op.id}`, 300, 24 * 60 * 60 * 1000)).allowed) return { error: "We're receiving a lot of requests right now. Please email us instead." };
  try {
    const row = await withTenant(op.id, (tx) => createInquiry(tx, { tenantId: op.id, actorId: null, source: "CALCULATOR" }, parsed.data));
    await notifyInquiry(op.id, row.id);
  } catch (e) {
    console.error("calculator inquiry failed", e);
    return { error: "Something went wrong. Please try again." };
  }
  return { done: op.thanks };
}
