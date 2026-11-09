import { adminDb, withTenant } from "@/db";
import { mapDodoStatus, mapStripeStatus, planLimitProblem } from "@/lib/billing";
import { paymentFailedEmail } from "@/lib/email-templates";
import { recordPayment, BookingError } from "./bookings";
import { appBaseUrl } from "./base-url";
import { sendMail } from "./mail";
import { audit } from "./shared";
import type { SubscriptionUpdate } from "./billing-providers/types";
import { emailTicket } from "./public-booking";
import type { Tx } from "@/db";

/** The part of a Stripe event we read. Everything else is ignored. */
export type StripeEvent = {
  id: string;
  type: string;
  account?: string;
  data: { object: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};

const secs = (n: unknown): Date | null => (typeof n === "number" && n > 0 ? new Date(n * 1000) : null);
const isoDate = (v: unknown): Date | null => {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

async function tenantFor(u: Pick<SubscriptionUpdate, "provider" | "tenantId" | "customerId">) {
  if (u.customerId) {
    const t = await adminDb().tenant.findFirst({ where: { billingProvider: u.provider, providerCustomerId: u.customerId } });
    if (t) return t;
  }
  return u.tenantId ? adminDb().tenant.findUnique({ where: { id: u.tenantId } }) : null;
}

/**
 * The one place a payment gateway's news reaches the database, whichever gateway it is. Each webhook reduces its
 * events to a SubscriptionUpdate; this applies it. The subscription is the source of truth, so replays are harmless.
 */
export async function applySubscriptionUpdate(u: SubscriptionUpdate): Promise<void> {
  const tenant = await tenantFor(u);
  if (!tenant) return;
  // A workspace that moved to another gateway ignores late news from the old one, unless it is a fresh activation.
  if (tenant.billingProvider && tenant.billingProvider !== u.provider && u.status !== "active") return;
  const status = u.status;
  await adminDb().tenant.update({
    where: { id: tenant.id },
    data: {
      billingProvider: u.provider,
      providerCustomerId: u.customerId ?? (tenant.billingProvider === u.provider ? tenant.providerCustomerId : null),
      providerSubscriptionId: u.subscriptionId ?? (tenant.billingProvider === u.provider ? tenant.providerSubscriptionId : null),
      ...(status
        ? {
            billingStatus: status,
            currentPeriodEnd: u.periodEnd ?? tenant.currentPeriodEnd,
            pastDueSince: status === "past_due" ? (tenant.pastDueSince ?? new Date()) : null,
            plan: "freight",
          }
        : {}),
    },
  });
}

/** A Stripe subscription object as a SubscriptionUpdate. */
function stripeUpdate(sub: Record<string, any>, deleted = false): SubscriptionUpdate { // eslint-disable-line @typescript-eslint/no-explicit-any
  const item = sub.items?.data?.[0];
  return {
    provider: "stripe",
    tenantId: typeof sub.metadata?.tenantId === "string" ? sub.metadata.tenantId : undefined,
    customerId: typeof sub.customer === "string" ? sub.customer : undefined,
    subscriptionId: typeof sub.id === "string" ? sub.id : undefined,
    status: deleted ? "canceled" : (mapStripeStatus(String(sub.status)) as SubscriptionUpdate["status"]),
    periodEnd: secs(sub.current_period_end) ?? secs(item?.current_period_end),
  };
}

async function ownerEmails(tenantId: string) {
  return adminDb().$queryRaw<{ email: string; name: string }[]>`
    select distinct u.email, u.name from memberships m join users u on u.id = m.user_id join roles r on r.id = m.role_id
    where m.tenant_id = ${tenantId}::uuid and m.status = 'active' and 'settings.manage' = any(r.permissions)`;
}

/** Records the card payment for a public booking, once, onto the operator whose Stripe account took it. */
async function applyTicketPayment(event: StripeEvent) {
  const session = event.data.object;
  const bookingId = session.metadata?.bookingId;
  if (typeof bookingId !== "string" || session.payment_status !== "paid") return;
  const owner = await adminDb().booking.findUnique({ where: { id: bookingId }, select: { tenantId: true, tenant: { select: { stripeAccountId: true } } } });
  // The event must come from the account that belongs to the booking's operator.
  if (!owner || !event.account || owner.tenant.stripeAccountId !== event.account) return;

  const reference = `stripe:${session.id}`;
  let recorded = false;
  await withTenant(owner.tenantId, async (tx: Tx) => {
    const invoice = await tx.invoice.findUnique({ where: { bookingId } });
    if (!invoice) return;
    if (await tx.payment.findFirst({ where: { invoiceId: invoice.id, reference } })) return; // already recorded
    try {
      await recordPayment(tx, { tenantId: owner.tenantId, actorId: null }, invoice.id, { method: "CARD", amount: Number(session.amount_total), reference });
      recorded = true;
    } catch (e) {
      if (!(e instanceof BookingError)) throw e;
      // Paid after the booking was cancelled or expired: leave a trail so the operator can refund in Stripe.
      await audit(tx, { tenantId: owner.tenantId, actorId: null, action: "payment.orphaned", entity: "invoice", entityId: invoice.id, after: { stripeSession: session.id, amount: session.amount_total, reason: e.message } });
    }
  });
  // Only the first delivery sends the ticket; a repeat of the same event does nothing.
  if (recorded) await emailTicket(owner.tenantId, bookingId, true).catch((e) => console.error("ticket email failed", e));
}

export async function handleStripeEvent(event: StripeEvent): Promise<void> {
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed": {
      if (obj.mode === "subscription") {
        const tenantId = obj.client_reference_id;
        if (typeof tenantId !== "string") return;
        await applySubscriptionUpdate({ provider: "stripe", tenantId, customerId: typeof obj.customer === "string" ? obj.customer : undefined, subscriptionId: typeof obj.subscription === "string" ? obj.subscription : undefined, status: "active" });
      } else if (obj.mode === "payment") {
        await applyTicketPayment(event);
      }
      return;
    }
    case "checkout.session.async_payment_succeeded":
      await applyTicketPayment(event);
      return;
    case "customer.subscription.created":
    case "customer.subscription.updated":
      await applySubscriptionUpdate(stripeUpdate(obj));
      return;
    case "customer.subscription.deleted":
      await applySubscriptionUpdate(stripeUpdate(obj, true));
      return;
    case "invoice.payment_failed": {
      await notifyPaymentFailed(await tenantFor({ provider: "stripe", customerId: typeof obj.customer === "string" ? obj.customer : undefined }));
      return;
    }
    default:
      return;
  }
}

async function notifyPaymentFailed(tenant: { id: string; name: string } | null) {
  if (!tenant) return;
  const base = await appBaseUrl().catch(() => process.env.APP_URL ?? "");
  for (const o of await ownerEmails(tenant.id)) await sendMail(o.email, paymentFailedEmail({ name: o.name, operator: tenant.name, url: `${base}/app/billing` }));
}

/** The part of a Dodo Payments webhook we read (Standard Webhooks body: `type` plus `data`). */
export type DodoEvent = { type: string; data: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Dodo subscription events. `data` is the subscription: subscription_id, status, next_billing_date, customer.customer_id,
 * metadata (we send tenantId at checkout). We trust `status` over the event name, except that the terminal events
 * (cancelled, expired, failed) always end access.
 */
export async function handleDodoEvent(event: DodoEvent, now = new Date()): Promise<void> {
  if (!event.type.startsWith("subscription.")) return; // payments, refunds, disputes: nothing to change here
  const d = event.data ?? {};
  const terminal = event.type === "subscription.cancelled" || event.type === "subscription.expired" || event.type === "subscription.failed";
  const status = terminal ? "canceled" : mapDodoStatus(String(d.status));
  const next = isoDate(d.next_billing_date);
  // Cancelled keeps what they paid for until the next billing date; expired and failed stop now.
  const periodEnd = status === "canceled" ? (event.type === "subscription.cancelled" && next && next > now ? next : now) : next;
  const update: SubscriptionUpdate = {
    provider: "dodo",
    tenantId: typeof d.metadata?.tenantId === "string" ? d.metadata.tenantId : undefined,
    customerId: typeof d.customer?.customer_id === "string" ? d.customer.customer_id : undefined,
    subscriptionId: typeof d.subscription_id === "string" ? d.subscription_id : undefined,
    status: status as SubscriptionUpdate["status"],
    periodEnd,
  };
  await applySubscriptionUpdate(update);
  if (event.type === "subscription.past_due" || event.type === "subscription.on_hold") await notifyPaymentFailed(await tenantFor(update));
}

/** Throws a plain-language error when adding one more `kind` would go past the operator's plan. */
export async function assertWithinPlan(tx: Tx, tenantId: string, kind: "vessel" | "user"): Promise<void> {
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { plan: true, billingStatus: true } });
  if (!tenant) return;
  const plan = tenant.billingStatus === "comped" ? null : tenant.plan;
  if (kind === "vessel") return; // plans limit people, not vessels
  const current = await tx.membership.count({ where: { tenantId, status: "active" } });
  const problem = planLimitProblem(plan, kind, current);
  if (problem) throw new BookingError("INVALID", problem);
}
