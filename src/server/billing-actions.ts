"use server";

import { redirect } from "next/navigation";
import { adminDb } from "@/db";
import { requirePermission } from "./auth";
import { appBaseUrl } from "./base-url";
import { activeProvider, BillingProviderError, providerById } from "./billing-providers";

export type BillingActionState = { error?: string };

// These deliberately use requirePermission, not requireWrite: a locked account must still be able to pay.

export async function subscribeAction(_prev: BillingActionState, _f: FormData): Promise<BillingActionState> { // eslint-disable-line @typescript-eslint/no-unused-vars
  const auth = await requirePermission("settings.manage");
  const provider = activeProvider();
  if (!provider) return { error: "Online billing isn't switched on yet. Contact support to subscribe." };
  const tenant = await adminDb().tenant.findUnique({ where: { id: auth.tenantId }, select: { offer: true, billingProvider: true, providerCustomerId: true } });
  if (!tenant) return { error: "Workspace not found." };
  let url: string;
  try {
    url = await provider.createCheckout({
      tenantId: auth.tenantId,
      email: auth.email,
      name: auth.name,
      offer: tenant.offer === "founding" ? "founding" : "standard",
      // Reuse their customer record only when it belongs to the gateway they're about to pay through.
      customerId: tenant.billingProvider === provider.id ? tenant.providerCustomerId : null,
      baseUrl: await appBaseUrl(),
    });
  } catch (e) {
    if (e instanceof BillingProviderError) return { error: e.message };
    throw e;
  }
  redirect(url);
}

export async function manageBillingAction(): Promise<void> {
  const auth = await requirePermission("settings.manage");
  const tenant = await adminDb().tenant.findUnique({ where: { id: auth.tenantId }, select: { billingProvider: true, providerCustomerId: true } });
  const provider = providerById(tenant?.billingProvider);
  if (!provider || !provider.configured() || !tenant?.providerCustomerId) redirect("/app/billing");
  let url: string | null = null;
  try {
    url = await provider.portalUrl(tenant.providerCustomerId, await appBaseUrl());
  } catch (e) {
    if (!(e instanceof BillingProviderError)) throw e;
    console.error("billing portal failed", e.message);
  }
  redirect(url ?? "/app/billing");
}
