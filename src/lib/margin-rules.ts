import { placeMatches } from "./rates";

/** Which markup applies to a rate for a customer. Pure, so the choice is easy to test. */
export type MarginRuleLike = { id: string; name: string; customer: string | null; mode: string | null; origin: string | null; destination: string | null; equipment: string | null; carrierId: string | null; markupBp: number };
export type RateFacts = { mode: string; origin: string; destination: string; equipment: string; carrierId: string | null };

/** "priya@acme.com" and "@acme.com" both match priya@acme.com. */
export function customerMatches(wanted: string, email: string | null | undefined): boolean {
  const e = email?.trim().toLowerCase();
  if (!e) return false;
  const w = wanted.trim().toLowerCase();
  return w.startsWith("@") ? e.endsWith(w) : e === w;
}

/** How specific a matching rule is, or null when it doesn't match. A customer always beats a carrier, which beats a lane. */
export function ruleScore(rule: MarginRuleLike, rate: RateFacts, customerEmail?: string | null): number | null {
  let score = 0;
  if (rule.customer) {
    if (!customerMatches(rule.customer, customerEmail)) return null;
    score += rule.customer.startsWith("@") ? 32 : 64;
  }
  if (rule.carrierId) {
    if (rule.carrierId !== rate.carrierId) return null;
    score += 16;
  }
  if (rule.origin) {
    if (!placeMatches(rate.origin, rule.origin)) return null;
    score += 4;
  }
  if (rule.destination) {
    if (!placeMatches(rate.destination, rule.destination)) return null;
    score += 4;
  }
  if (rule.equipment) {
    if (rule.equipment.trim().toLowerCase() !== rate.equipment.trim().toLowerCase()) return null;
    score += 2;
  }
  if (rule.mode) {
    if (rule.mode !== rate.mode) return null;
    score += 1;
  }
  return score;
}

/** The most specific matching rule. Rules come newest first, so of two equally specific ones the newer wins. */
export function pickRule<T extends MarginRuleLike>(rules: readonly T[], rate: RateFacts, customerEmail?: string | null): T | null {
  let best: { rule: T; score: number } | null = null;
  for (const rule of rules) {
    const score = ruleScore(rule, rate, customerEmail);
    if (score !== null && (!best || score > best.score)) best = { rule, score };
  }
  return best?.rule ?? null;
}
