/** Line items, totals and statuses for freight quotes and invoices. Money is whole minor units; tax is in basis points (1200 = 12%). */

/** unitCost is what the line costs you (the buy rate). It is staff-only: never printed, never shown to customers. */
export type BillLine = { description: string; quantity: number; unitPrice: number; unitCost?: number | null };
export type PricedLine = BillLine & { amount: number; costAmount: number | null };
/** cost and margin count only lines that carry a cost; `costed` says how many did. */
export type Totals = { lines: PricedLine[]; subtotal: number; tax: number; total: number; cost: number; margin: number; costed: number };

/** Postgres INTEGER holds just over 2.1 billion; stay clear of it. */
export const MAX_MINOR = 2_000_000_000;

export class BillingMathError extends Error {}

/** Each line is quantity × unit price rounded to a whole minor unit; tax is on the subtotal, rounded once. */
export function computeTotals(lines: readonly BillLine[], taxBp: number): Totals {
  const priced = lines.map((l) => {
    const amount = Math.round(l.quantity * l.unitPrice);
    if (!Number.isFinite(amount) || amount < 0 || amount > MAX_MINOR) throw new BillingMathError(`"${l.description}" comes to too large an amount.`);
    const hasCost = typeof l.unitCost === "number" && Number.isFinite(l.unitCost);
    const costAmount = hasCost ? Math.round(l.quantity * (l.unitCost as number)) : null;
    if (costAmount !== null && (costAmount < 0 || costAmount > MAX_MINOR)) throw new BillingMathError(`The cost of "${l.description}" is too large.`);
    return { ...l, amount, costAmount };
  });
  const subtotal = priced.reduce((n, l) => n + l.amount, 0);
  const tax = Math.round((subtotal * taxBp) / 10_000);
  const total = subtotal + tax;
  if (total > MAX_MINOR) throw new BillingMathError("The total is too large.");
  const costedLines = priced.filter((l) => l.costAmount !== null);
  const cost = costedLines.reduce((n, l) => n + (l.costAmount ?? 0), 0);
  const costedSell = costedLines.reduce((n, l) => n + l.amount, 0);
  return { lines: priced, subtotal, tax, total, cost, margin: costedSell - cost, costed: costedLines.length };
}

/** Margin as basis points of the sell price (gross margin). 0 when nothing is sold. */
export const marginBp = (sell: number, cost: number) => (sell > 0 ? Math.round(((sell - cost) * 10_000) / sell) : 0);

/** Below the workspace minimum? Only judged when at least one line carries a cost and a minimum is set. */
export function belowMinimumMargin(t: Pick<Totals, "lines" | "costed" | "cost">, minBp: number): boolean {
  if (minBp <= 0 || t.costed === 0) return false;
  const sell = t.lines.filter((l) => l.costAmount !== null).reduce((n, l) => n + l.amount, 0);
  return marginBp(sell, t.cost) < minBp;
}

/** "12" or "12.5" percent → basis points, or null when it isn't a sensible percentage. */
export function percentToBp(text: string): number | null {
  const t = text.trim().replace(/%$/, "").trim();
  if (t === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const bp = Math.round(Number(t) * 100);
  return bp <= 10_000 ? bp : null;
}

export const bpToPercent = (bp: number) => String(bp / 100);

/** Adds days to a "YYYY-MM-DD" day, in UTC so daylight saving can't shift it. */
export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const QUOTE_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = { DRAFT: "Draft", SENT: "Sent", ACCEPTED: "Accepted", REJECTED: "Rejected" };
/** A quote can be reopened to draft from anywhere, so a mistaken click is never permanent. */
const QUOTE_NEXT: Record<QuoteStatus, readonly QuoteStatus[]> = { DRAFT: ["SENT", "ACCEPTED", "REJECTED"], SENT: ["ACCEPTED", "REJECTED", "DRAFT"], ACCEPTED: ["DRAFT"], REJECTED: ["DRAFT"] };
export const nextQuoteStatuses = (from: string): readonly QuoteStatus[] => QUOTE_NEXT[from as QuoteStatus] ?? [];
export const canMoveQuote = (from: string, to: string) => nextQuoteStatuses(from).includes(to as QuoteStatus);

export const INVOICE_STATUSES = ["UNPAID", "PAID", "VOID"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = { UNPAID: "Unpaid", PAID: "Paid", VOID: "Void" };
const INVOICE_NEXT: Record<InvoiceStatus, readonly InvoiceStatus[]> = { UNPAID: ["PAID", "VOID"], PAID: ["UNPAID"], VOID: [] };
export const nextInvoiceStatuses = (from: string): readonly InvoiceStatus[] => INVOICE_NEXT[from as InvoiceStatus] ?? [];
export const canMoveInvoice = (from: string, to: string) => nextInvoiceStatuses(from).includes(to as InvoiceStatus);

/** An unpaid invoice is overdue once its due day has passed (the due day itself is still fine). */
export const isOverdue = (status: string, dueOn: string, today: string) => status === "UNPAID" && dueOn < today;

/** What is saved in a document's `lines` column. The cost is kept only on lines that have one. */
export const storedLines = (t: Totals) =>
  t.lines.map((l) => (l.costAmount !== null ? { description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, unitCost: l.unitCost as number } : { description: l.description, quantity: l.quantity, unitPrice: l.unitPrice }));

/** Reads the JSON stored on a document back into lines, ignoring anything malformed. */
export function linesOf(json: unknown): BillLine[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x) => {
    const o = x as Partial<BillLine> | null;
    if (!(o && typeof o.description === "string" && typeof o.quantity === "number" && typeof o.unitPrice === "number")) return [];
    const line: BillLine = { description: o.description, quantity: o.quantity, unitPrice: o.unitPrice };
    if (typeof o.unitCost === "number" && Number.isFinite(o.unitCost)) line.unitCost = o.unitCost;
    return [line];
  });
}
