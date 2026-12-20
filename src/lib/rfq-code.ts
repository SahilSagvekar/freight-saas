import { createHmac, timingSafeEqual } from "node:crypto";
import { secretKey } from "./session";

/**
 * The private link a carrier answers a rate request on: "RQ1.<recipient id>.<signature>". Signed like tracking codes,
 * with its own prefix and purpose, so it can't be guessed, edited, or swapped for another kind of code.
 */
const PREFIX = "RQ1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sign = (id: string) => createHmac("sha256", secretKey()).update(`rate-request-reply:${id.toLowerCase()}`).digest("base64url").slice(0, 22);

export const rfqCode = (recipientId: string) => `${PREFIX}.${recipientId.toLowerCase()}.${sign(recipientId)}`;

export function readRfqCode(input: string): string | null {
  const [prefix, id, sig] = decodeURIComponent(input.trim()).split(".");
  if (prefix !== PREFIX || !id || !sig || !UUID.test(id)) return null;
  const expected = Buffer.from(sign(id));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected) ? id.toLowerCase() : null;
}
