import { createHash } from "node:crypto";
import { linesOf } from "./freight-billing";

/**
 * A canonical SHA-256 hash of the quote terms the customer is accepting.
 *
 * The hash covers everything that determines the price and validity:
 *   lines (description|quantity|unitPrice for each), subtotal, taxTotal, total,
 *   currency, taxBp, and validUntil (empty string if not set).
 *
 * Stored when the quote is sent; re-checked on accept. If staff edit the quote
 * after sending, the hash changes and the customer's old accept is refused with a
 * "please review the new version" message.
 *
 * The hash is public (stored client-side in a hidden form field) so it must not
 * contain any private data, only what the customer already sees.
 */
export function quoteTermsHash(quote: {
  lines: unknown;
  subtotal: number;
  taxTotal: number;
  total: number;
  currency: string;
  taxBp: number;
  validUntil?: Date | null;
}): string {
  const lines = linesOf(quote.lines);
  const lineStr = lines
    .map((l) => `${l.description}|${l.quantity}|${l.unitPrice}`)
    .join("\n");
  const canonical = [
    lineStr,
    String(quote.subtotal),
    String(quote.taxTotal),
    String(quote.total),
    quote.currency.toUpperCase(),
    String(quote.taxBp),
    quote.validUntil ? quote.validUntil.toISOString().slice(0, 10) : "",
  ].join(":");
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}
