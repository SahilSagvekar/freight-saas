import { BillingProviderError, type BillingProvider } from "./types";

/**
 * Dodo Payments (a merchant of record). Settings:
 *   DODO_PAYMENTS_API_KEY            API key (Developer → API Keys)
 *   DODO_PAYMENTS_WEBHOOK_KEY        signing secret of the webhook endpoint (Developer → Webhooks)
 *   DODO_PAYMENTS_ENVIRONMENT        "test_mode" (default) or "live_mode"
 *   DODO_PRODUCT_ID                  the $149/month subscription product
 *   DODO_FOUNDING_DISCOUNT_CODE      a discount on that product that lasts the first 2 billing cycles ($100 off, or 67.11%)
 *   DODO_API_BASE                    optional, overrides the API host
 *
 * Endpoints used (Dodo docs): POST /checkouts and POST /customers/{id}/customer-portal/session.
 */
export const dodoConfigured = () => Boolean(process.env.DODO_PAYMENTS_API_KEY && process.env.DODO_PRODUCT_ID);

const apiBase = () => process.env.DODO_API_BASE ?? (process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode" ? "https://live.dodopayments.com" : "https://test.dodopayments.com");

async function call<T>(path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<T> {
  const key = process.env.DODO_PAYMENTS_API_KEY;
  if (!key) throw new BillingProviderError("Dodo Payments is not configured");
  const res = await fetch(`${apiBase()}${path}`, {
    method: init.method,
    headers: { Authorization: `Bearer ${key}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!res.ok) throw new BillingProviderError(json.message ?? json.error ?? `Dodo Payments error ${res.status}`);
  return json;
}

export const dodoProvider: BillingProvider = {
  id: "dodo",
  configured: dodoConfigured,
  async createCheckout(p) {
    const founding = p.offer === "founding";
    const code = process.env.DODO_FOUNDING_DISCOUNT_CODE;
    // Failing loudly beats quietly charging $149 to someone who was promised the founding price.
    if (founding && !code) throw new BillingProviderError("The founding discount isn't set up yet. Contact support.");
    const session = await call<{ checkout_url?: string }>("/checkouts", {
      method: "POST",
      body: {
        product_cart: [{ product_id: process.env.DODO_PRODUCT_ID, quantity: 1 }],
        ...(p.customerId ? { customer: { customer_id: p.customerId } } : { customer: { email: p.email, name: p.name } }),
        ...(founding ? { discount_codes: [code] } : {}),
        return_url: `${p.baseUrl}/app/billing?done=1`,
        metadata: { tenantId: p.tenantId, offer: p.offer },
      },
    });
    if (!session.checkout_url) throw new BillingProviderError("Dodo Payments did not return a checkout link");
    return session.checkout_url;
  },
  async portalUrl(customerId, baseUrl) {
    const res = await call<{ link?: string }>(`/customers/${encodeURIComponent(customerId)}/customer-portal/session?${new URLSearchParams({ return_url: `${baseUrl}/app/billing` })}`, { method: "POST" });
    return res.link ?? null;
  },
};
