import { dodoProvider } from "./dodo";
import { stripeProvider } from "./stripe";
import type { BillingProvider, ProviderId } from "./types";

export * from "./types";

const ALL: Record<ProviderId, BillingProvider> = { stripe: stripeProvider, dodo: dodoProvider };

export const providerById = (id: string | null | undefined): BillingProvider | undefined => (id && id in ALL ? ALL[id as ProviderId] : undefined);

/**
 * The provider new customers pay through. BILLING_PROVIDER picks one ("dodo" or "stripe"); left unset, the first
 * configured one is used (Dodo first, since it is the merchant of record). Null means online billing isn't set up.
 */
export function activeProvider(): BillingProvider | null {
  const chosen = providerById(process.env.BILLING_PROVIDER);
  if (chosen) return chosen.configured() ? chosen : null;
  return [dodoProvider, stripeProvider].find((p) => p.configured()) ?? null;
}
