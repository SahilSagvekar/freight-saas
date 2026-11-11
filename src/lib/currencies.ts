import { REGIONS } from "./regions";

/** The currencies offered in pickers: the common trading ones first, then every country currency we know about. */
const FIRST = ["USD", "CAD", "EUR", "GBP", "MXN", "CNY", "INR", "AED", "JPY", "AUD"];
export const CURRENCIES: string[] = [...new Set([...FIRST, ...REGIONS.map((r) => r.currency).sort()])];

/** A short label like "USD · US dollar". Falls back to the code alone if the runtime doesn't know the name. */
export function currencyLabel(code: string): string {
  try {
    const name = new Intl.DisplayNames(["en"], { type: "currency" }).of(code);
    return name && name !== code ? `${code} · ${name}` : code;
  } catch {
    return code;
  }
}

export const isCurrency = (code: string) => /^[A-Z]{3}$/.test(code);
