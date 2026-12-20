import { createHmac, timingSafeEqual } from "node:crypto";
import { adminDb, withTenant, type Tx } from "@/db";
import { canMoveShipment, type ShipmentStatus } from "@/lib/shipment";
import { audit, getTenantConfig } from "./shared";
import { setShipmentStatus } from "./shipments";

/**
 * Live ocean tracking through Terminal49: we register a bill of lading, booking or container number, and Terminal49
 * calls our webhook as the container moves. Each event is written to the shipment's history, and the status moves
 * forward when the event clearly means it (departed → in transit, arrived/discharged → arrived). It never moves back.
 *
 * Needs TERMINAL49_API_KEY, and TERMINAL49_WEBHOOK_SECRET for the webhook at /api/tracking/terminal49.
 */
export const trackingConfigured = () => Boolean(process.env.TERMINAL49_API_KEY);

export const NUMBER_TYPES = { BOL: "bill_of_lading", BOOKING: "booking_number", CONTAINER: "container" } as const;
export type NumberType = keyof typeof NUMBER_TYPES;
export const NUMBER_TYPE_LABELS: Record<NumberType, string> = { BOL: "Bill of lading", BOOKING: "Booking number", CONTAINER: "Container number" };

export class TrackingError extends Error {}

type Ctx = { tenantId: string; actorId: string | null };

export function monthStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export async function trackingUsage(tx: Tx, now = new Date()) {
  const [used, { trackingMonthlyLimit }] = await Promise.all([tx.trackingSubscription.count({ where: { createdAt: { gte: monthStart(now) }, status: { not: "FAILED" } } }), getTenantConfig(tx)]);
  return { used, limit: trackingMonthlyLimit };
}

type Fetcher = typeof fetch;

/** Registers a number with Terminal49. `fetcher` is swappable for tests. */
export async function startTracking(tx: Tx, ctx: Ctx, input: { shipmentId: string; numberType: NumberType; number: string; scac?: string | null }, fetcher: Fetcher = fetch) {
  const key = process.env.TERMINAL49_API_KEY;
  if (!key) throw new TrackingError("Live tracking isn't set up on this server.");
  const shipment = await tx.shipment.findUnique({ where: { id: input.shipmentId }, select: { id: true, mode: true } });
  if (!shipment) throw new TrackingError("That shipment no longer exists.");
  if (shipment.mode !== "OCEAN") throw new TrackingError("Live tracking covers ocean shipments.");
  const number = input.number.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9-]{4,40}$/.test(number)) throw new TrackingError("Enter the number as printed, letters and digits only.");
  const scac = input.scac?.trim().toUpperCase() || null;
  if (scac && !/^[A-Z]{4}$/.test(scac)) throw new TrackingError("The carrier code (SCAC) is 4 letters, e.g. MAEU.");
  const dup = await tx.trackingSubscription.findFirst({ where: { shipmentId: input.shipmentId, number, status: { in: ["PENDING", "ACTIVE"] } }, select: { id: true } });
  if (dup) throw new TrackingError("This number is already being tracked on this shipment.");
  const { used, limit } = await trackingUsage(tx);
  if (used >= limit) throw new TrackingError(`You've used all ${limit} live-tracking numbers included this month. Raise the limit under Settings, or wait for next month.`);

  const res = await fetcher("https://api.terminal49.com/v2/tracking_requests", {
    method: "POST",
    headers: { authorization: `Token ${key}`, "content-type": "application/vnd.api+json" },
    body: JSON.stringify({ data: { type: "tracking_request", attributes: { request_type: NUMBER_TYPES[input.numberType], request_number: number, ...(scac ? { scac } : { auto_detect_vocc_scac: true }), ref_numbers: [input.shipmentId] } } }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => ({}))) as { data?: { id?: string; attributes?: { status?: string; failed_reason?: string } }; errors?: { detail?: string; title?: string }[] };
  if (!res.ok || !body.data?.id) {
    const reason = body.errors?.[0]?.detail ?? body.errors?.[0]?.title ?? `status ${res.status}`;
    throw new TrackingError(`The tracking service refused that number: ${reason}`);
  }
  const row = await tx.trackingSubscription.create({
    data: { tenantId: ctx.tenantId, shipmentId: input.shipmentId, provider: "terminal49", numberType: input.numberType, number, scac, externalId: body.data.id, status: body.data.attributes?.status === "failed" ? "FAILED" : "PENDING", error: body.data.attributes?.failed_reason ?? null },
  });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "tracking.start", entity: "shipment", entityId: input.shipmentId, after: { number, numberType: input.numberType } });
  return row;
}

export async function stopTracking(tx: Tx, ctx: Ctx, id: string) {
  const res = await tx.trackingSubscription.updateMany({ where: { id, status: { in: ["PENDING", "ACTIVE"] } }, data: { status: "STOPPED" } });
  if (res.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "tracking.stop", entity: "tracking", entityId: id });
  return res.count > 0;
}

/** Terminal49 signs the raw body with HMAC-SHA256 (hex) using the webhook's secret. */
export function verifyTerminal49Signature(rawBody: string, signature: string | null, secret: string | undefined): boolean {
  if (!secret || !signature) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"));
  const given = Buffer.from(signature.trim().toLowerCase());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type Included = { id?: string; type?: string; attributes?: Record<string, unknown>; relationships?: Record<string, { data?: { id?: string; type?: string } | null }> };
type Notification = { data?: { attributes?: { event?: string }; relationships?: Record<string, { data?: { id?: string; type?: string } | null }> }; included?: Included[] };

/** Readable text for the transport events we expect. Unknown events are still recorded, with their raw name. */
const EVENT_TEXT: Record<string, string> = {
  "container.transport.empty_out": "Empty container picked up",
  "container.transport.full_in": "Loaded container delivered to the port",
  "container.transport.vessel_loaded": "Loaded on the vessel",
  "container.transport.vessel_departed": "Vessel departed",
  "container.transport.transshipment_arrived": "Arrived at transshipment port",
  "container.transport.transshipment_discharged": "Discharged for transshipment",
  "container.transport.transshipment_loaded": "Loaded at transshipment port",
  "container.transport.transshipment_departed": "Departed transshipment port",
  "container.transport.vessel_arrived": "Vessel arrived",
  "container.transport.vessel_discharged": "Discharged from the vessel",
  "container.transport.full_out": "Picked up from the terminal",
  "container.transport.empty_in": "Empty container returned",
  "shipment.estimated.arrival": "Estimated arrival updated",
  "tracking_request.succeeded": "Tracking started",
  "tracking_request.failed": "Tracking could not start",
  "container.pickup_lfd.changed": "Last free day changed",
};

/** The status an event implies, if any. Only forward moves are ever applied. */
const EVENT_STATUS: Record<string, ShipmentStatus> = {
  "container.transport.vessel_departed": "IN_TRANSIT",
  "container.transport.vessel_arrived": "ARRIVED",
  "container.transport.vessel_discharged": "ARRIVED",
};
const ORDER: ShipmentStatus[] = ["BOOKED", "PICKED_UP", "IN_TRANSIT", "ARRIVED", "CLEARED", "DELIVERED"];

export function readNotification(n: Notification) {
  const event = String(n.data?.attributes?.event ?? "");
  const inc = n.included ?? [];
  const tr = inc.find((i) => i.type === "tracking_request");
  const te = inc.find((i) => i.type === "transport_event");
  const locId = te?.relationships?.location?.data?.id;
  const loc = inc.find((i) => i.id === locId && (i.type === "port" || i.type === "terminal" || i.type === "metro_area"));
  const locationName = [loc?.attributes?.name, loc?.attributes?.locode ?? te?.attributes?.location_locode].filter(Boolean).join(" ").trim();
  const container = (te?.attributes?.container_number ?? inc.find((i) => i.type === "container")?.attributes?.number) as string | undefined;
  const eta = inc.find((i) => i.type === "shipment")?.attributes?.pod_eta_at as string | undefined;
  return {
    event,
    trackingRequestId: tr?.id ?? (n.data?.relationships?.reference_object?.data?.type === "tracking_request" ? n.data.relationships.reference_object.data.id : undefined),
    text: EVENT_TEXT[event] ?? event.replace(/[._]/g, " "),
    location: locationName || null,
    container: container ?? null,
    at: (te?.attributes?.timestamp as string | undefined) ?? null,
    eta: event === "shipment.estimated.arrival" && eta ? eta : null,
    failedReason: (tr?.attributes?.failed_reason as string | undefined) ?? null,
  };
}

/** Applies one webhook delivery. Returns what it did, for the response body and the logs. */
export async function applyTerminal49Notification(n: Notification): Promise<{ ok: boolean; note: string }> {
  const info = readNotification(n);
  if (!info.trackingRequestId) return { ok: true, note: "no tracking request in payload" };
  const sub = await adminDb().trackingSubscription.findUnique({ where: { externalId: info.trackingRequestId }, select: { id: true, tenantId: true, shipmentId: true, status: true } });
  if (!sub) return { ok: true, note: "unknown tracking request" };
  if (sub.status === "STOPPED") return { ok: true, note: "tracking stopped" };
  await withTenant(sub.tenantId, async (tx) => {
    const ctx = { tenantId: sub.tenantId, actorId: null };
    if (info.event === "tracking_request.failed") {
      await tx.trackingSubscription.update({ where: { id: sub.id }, data: { status: "FAILED", error: info.failedReason?.slice(0, 300) ?? "The carrier didn't recognise the number." } });
      return;
    }
    await tx.trackingSubscription.update({ where: { id: sub.id }, data: { status: "ACTIVE", lastStatus: info.text, lastEventAt: info.at ? new Date(info.at) : new Date(), error: null } });
    if (info.event === "tracking_request.succeeded") return;
    const note = [info.text, info.container ? `(${info.container})` : null, info.eta ? `ETA ${info.eta.slice(0, 10)}` : null, "· live tracking"].filter(Boolean).join(" ");
    const s = await tx.shipment.findUnique({ where: { id: sub.shipmentId }, select: { status: true, eta: true } });
    if (!s) return;
    if (info.eta) await tx.shipment.update({ where: { id: sub.shipmentId }, data: { eta: new Date(`${info.eta.slice(0, 10)}T00:00:00.000Z`) } });
    const target = EVENT_STATUS[info.event];
    const forward = target && ORDER.indexOf(target) > ORDER.indexOf(s.status as ShipmentStatus) && canMoveShipment(s.status, target);
    if (forward) {
      const res = await setShipmentStatus(tx, ctx, sub.shipmentId, target, { note, location: info.location ?? undefined });
      if (res.ok) return;
    }
    await tx.shipmentEvent.create({ data: { tenantId: sub.tenantId, shipmentId: sub.shipmentId, status: s.status, note: note.slice(0, 500), location: info.location } });
  });
  return { ok: true, note: info.event };
}
