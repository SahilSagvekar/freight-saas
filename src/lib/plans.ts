/**
 * The plan and the pricing, in one place. The landing page, signup, billing screen and the payment gateways all read from here.
 *
 * There is ONE plan. New workspaces start a 14-day trial with no card. The first FOUNDING_CAP sign-ups get the
 * founding offer: an introductory price for the first INTRO_CYCLES monthly payments, then the standard price for as
 * long as they stay subscribed. Everyone after that pays the standard price from day one of the subscription.
 *
 * Limits count people (active team members), not vessels.
 */
export type PlanId = "freight";
export type Offer = "founding" | "standard";

export type Plan = {
  id: PlanId;
  name: string;
  monthlyUsd: number;
  tagline: string;
  maxUsers: number;
  features: string[];
};

export const TRIAL_DAYS = 14;

export const PRICING = {
  standardUsd: 149,
  /** What founding customers pay for each of the first INTRO_CYCLES monthly payments. */
  introUsd: 49,
  introCycles: 2,
} as const;

/** How many workspaces can ever take the founding offer. Override with FOUNDING_CAP (read at runtime). */
export const DEFAULT_FOUNDING_CAP = 10;
export const foundingCap = (): number => {
  const n = Number(process.env.FOUNDING_CAP);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_FOUNDING_CAP;
};

export const FREIGHT_PLAN: Plan = {
  id: "freight",
  name: "Freight",
  monthlyUsd: PRICING.standardUsd,
  tagline: "Inquiries to invoices for a freight forwarder.",
  maxUsers: 10,
  features: ["Inquiries, quotes and shipments", "Documents and tracking links", "Freight invoices and payments", "Up to 10 people on your team", "Email support"],
};

export const PLANS: Plan[] = [FREIGHT_PLAN];

/** Workspaces created before the single plan have "starter" or "operator"; they are all the Freight plan now. */
export const planById = (id: string | null | undefined): Plan | undefined => (id === "freight" || id === "starter" || id === "operator" ? FREIGHT_PLAN : undefined);

/** What a workspace on `offer` pays, in words the UI and emails can reuse. */
export function priceSummary(offer: Offer | string | null | undefined): string {
  return offer === "founding"
    ? `$${PRICING.introUsd}/month for your first ${PRICING.introCycles * 30} days, then $${PRICING.standardUsd}/month`
    : `$${PRICING.standardUsd}/month`;
}
