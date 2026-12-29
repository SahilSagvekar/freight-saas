import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { linesOf } from "./freight-billing";
import { secretKey } from "./session";

/**
 * A quote's customer link: "HQ1.<quote id>.<signature>". Same idea as a tracking code, with its own prefix and HMAC
 * text, so neither can be passed off as the other. Whoever holds the link can read and answer that one quote.
 */
const PREFIX = "HQ1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sign = (id: string) => createHmac("sha256", secretKey()).update(`quote-link:${id.toLowerCase()}`).digest("base64url").slice(0, 22);

export const quoteCode = (quoteId: string) => `${PREFIX}.${quoteId.toLowerCase()}.${sign(quoteId)}`;

export function readQuoteCode(input: string): string | null {
  const [prefix, id, sig] = input.trim().split(".");
  if (prefix !== PREFIX || !id || !sig || !UUID.test(id)) return null;
  const expected = Buffer.from(sign(id));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected) ? id.toLowerCase() : null;
}

type Terms = { lines: unknown; total: number; currency: string; taxBp: number; validUntil: Date | null; notes: string | null; origin: string; destination: string; mode: string };

/** A fingerprint of what the customer sees. Sent back with their answer, so nobody accepts a price that changed under them. */
export function quoteTermsHash(q: Terms): string {
  const seen = [linesOf(q.lines).map((l) => [l.description, l.quantity, l.unitPrice]), q.total, q.currency, q.taxBp, q.validUntil?.toISOString().slice(0, 10) ?? "", q.notes ?? "", q.origin, q.destination, q.mode];
  return createHash("sha256").update(JSON.stringify(seen)).digest("hex").slice(0, 32);
}
