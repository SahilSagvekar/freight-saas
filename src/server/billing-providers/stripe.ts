import { BillingProviderError, type BillingProvider } from "./types";
import { createPortalSession, createSubscriptionCheckout, stripeConfigured, StripeError, subscriptionPriceId } from "../stripe";

export const stripeProvider: BillingProvider = {
  id: "stripe",
  configured: () => stripeConfigured() && Boolean(subscriptionPriceId()),
  async createCheckout(p) {
    try {
      return await createSubscriptionCheckout({ tenantId: p.tenantId, email: p.email, offer: p.offer, customerId: p.customerId, baseUrl: p.baseUrl });
    } catch (e) {
      if (e instanceof StripeError) throw new BillingProviderError(e.message);
      throw e;
    }
  },
  async portalUrl(customerId, baseUrl) {
    try {
      return await createPortalSession(customerId, baseUrl);
    } catch (e) {
      if (e instanceof StripeError) throw new BillingProviderError(e.message);
      throw e;
    }
  },
};
