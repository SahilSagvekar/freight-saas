import { createHmac, timingSafeEqual } from "node:crypto";
import { secretKey } from "./session";

/**
 * What a quote's customer link carries: "HQ1.<quote id>.<signature>".
 * Uses a different prefix and HMAC domain from tracking codes ("HS1") and ticket codes ("HT1"),
 * so a tracking code can never be passed off as a quote link and vice versa.
 *
 * The signature is an HMAC-SHA-256 of "quote-link:<id>" — the domain string is purposely distinct
 * so the same id signed for a different purpose produces a different token.
 */
const PREFIX = "HQ1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sign = (id: string) =>
  createHmac("sha256", secretKey())
    .update(`quote-link:${id.toLowerCase()}`)
    .digest("base64url")
    .slice(0, 22);

/** Produces a URL-safe code like "HQ1.<uuid>.<sig>" for embedding in /q/<code> links. */
export const quoteCode = (quoteId: string): string =>
  `${PREFIX}.${quoteId.toLowerCase()}.${sign(quoteId)}`;

/**
 * Returns the quote id from a genuine code, or null for anything invalid.
 * Tolerates leading/trailing whitespace and a full /q/ URL prefix so users can paste the whole link.
 * Comparison is timing-safe so a timing oracle cannot recover the HMAC byte by byte.
 */
export function readQuoteCode(input: string): string | null {
  const raw = input.trim();
  // Strip a full URL prefix if someone pastes the link rather than just the code.
  const code = raw.includes("/q/")
    ? decodeURIComponent(raw.split("/q/")[1]!.split(/[?#]/)[0]!)
    : raw;
  const [prefix, id, sig] = code.split(".");
  if (prefix !== PREFIX || !id || !sig || !UUID.test(id)) return null;
  const expected = Buffer.from(sign(id));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? id.toLowerCase()
    : null;
}
