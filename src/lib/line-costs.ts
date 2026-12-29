import type { BillLine } from "./freight-billing";

/** Drops the buy price from every line: for people who may not see it, and for anything they send back. */
export const withoutCosts = (lines: readonly BillLine[]): BillLine[] => lines.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice }));

/**
 * Puts known buy prices back on lines saved by someone who can't see them, matching by description (each known line is
 * used once). A cost whose line was renamed goes to the next line without one, so renaming a charge can't slip a quote
 * past the minimum margin. Whatever cost the browser sent is ignored.
 */
export function restoreCosts(lines: readonly BillLine[], known: readonly BillLine[]): BillLine[] {
  const left = known.filter((k) => typeof k.unitCost === "number");
  const matched: BillLine[] = withoutCosts(lines).map((l) => {
    const i = left.findIndex((k) => k.description.trim() === l.description.trim());
    return i < 0 ? l : { ...l, unitCost: left.splice(i, 1)[0]!.unitCost };
  });
  return matched.map((l) => (l.unitCost === undefined && left.length ? { ...l, unitCost: left.shift()!.unitCost } : l));
}
