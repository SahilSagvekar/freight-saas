import type { Offer } from "@/lib/plans";

export type ProviderId = "stripe" | "dodo";

export class BillingProviderError extends Error {}

export type CheckoutInput = {
  tenantId: string;
  email: string;
  name: string;
  offer: Offer;
  /** Set when this workspace already has a customer record at this provider. */
  customerId?: string | null;
  baseUrl: string;
};

/**
 * What the app needs from a payment gateway. Everything gateway-specific lives behind this: the app never learns
 * what a "price id" or a "checkout session" is. To add a gateway, implement this, add it to ./index.ts and add a
 * webhook route that turns its events into SubscriptionUpdate (see applySubscriptionUpdate in ../billing.ts).
 */
export interface BillingProvider {
  id: ProviderId;
  /** True when every setting this provider needs is present, so it can be offered to customers. */
  configured(): boolean;
  /** A hosted page where the customer pays. Returns its URL. */
  createCheckout(input: CheckoutInput): Promise<string>;
  /** A hosted page where the customer updates the card, downloads invoices or cancels. Null if the provider has none. */
  portalUrl(customerId: string, baseUrl: string): Promise<string | null>;
}

/** The provider-neutral shape every webhook is reduced to before it touches the database. */
export type SubscriptionUpdate = {
  provider: ProviderId;
  /** Our own tenant id, when the provider echoed it back (checkout metadata). */
  tenantId?: string;
  customerId?: string;
  subscriptionId?: string;
  /** null: nothing to change (only ids are linked). */
  status: "active" | "past_due" | "canceled" | null;
  /** When the period they've paid for ends. */
  periodEnd?: Date | null;
};
