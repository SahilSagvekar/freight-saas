import { createHmac } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { adminDb, closeDb, withTenant } from "@/db";
import type { ShipmentInput } from "@/lib/schemas";
import { GET as listShipments } from "@/app/api/v1/shipments/route";
import { GET as listPrices } from "@/app/api/v1/prices/route";
import { POST as postInquiry } from "@/app/api/v1/inquiries/route";
import { POST as terminal49Webhook } from "@/app/api/tracking/terminal49/route";
import { authenticateApiKey, createApiKey, revokeApiKey } from "@/server/api-keys";
import { clearLiveRateCache, fetchLiveRates } from "@/server/live-rates";
import { createRate } from "@/server/rates";
import { setTenantSetting } from "@/server/shared";
import { createShipment } from "@/server/shipments";
import { applyTerminal49Notification, readNotification, startTracking, verifyTerminal49Signature } from "@/server/tracking";
import { makeTenant } from "./helpers";

afterAll(closeDb);
afterEach(() => {
  delete process.env.TERMINAL49_API_KEY;
  delete process.env.TERMINAL49_WEBHOOK_SECRET;
  delete process.env.LIVE_RATES_URL;
});

const party = (name: string) => ({ name, address: "1 Road", phone: "", email: "", taxId: "" });
const shipment = (over: Partial<ShipmentInput> = {}): ShipmentInput => ({ mode: "OCEAN", customerRef: "", shipper: party("Acme"), consignee: party("Bolt"), notifyParty: null, origin: "A", destination: "B", incoterm: "", carrier: "", vesselOrFlight: "", voyageNo: "", masterNo: "", houseNo: "", containerNo: "", sealNo: "", etd: "", eta: "", goods: "Tiles", marks: "", currency: "USD", notes: "", packages: [{ quantity: 1, packageType: "Pallet", description: "x", lengthCm: null, widthCm: null, heightCm: null, grossWeightKg: 10, marks: "", hsCode: "", declaredValue: null }], ...over });

describe("API keys and the REST API", () => {
  it("authenticates, scopes to the workspace, and stops working when revoked", async () => {
    const a = await makeTenant("Alpha");
    const b = await makeTenant("Bravo");
    const ctx = { tenantId: a.tenantId, actorId: a.ownerUserId };
    const { row, key } = await withTenant(a.tenantId, (tx) => createApiKey(tx, ctx, "Website"));
    expect(key).toMatch(/^hl_live_/);
    expect((await adminDb().apiKey.findUniqueOrThrow({ where: { id: row.id } })).keyHash).not.toContain(key);
    await withTenant(a.tenantId, (tx) => createShipment(tx, ctx, shipment()));
    await withTenant(b.tenantId, (tx) => createShipment(tx, { tenantId: b.tenantId, actorId: null }, shipment()));

    const auth = await authenticateApiKey(`Bearer ${key}`);
    expect(auth.ok && auth.caller.tenantId).toBe(a.tenantId);
    expect((await authenticateApiKey("Bearer hl_live_wrongwrongwrongwrongwrong")).ok).toBe(false);
    expect((await authenticateApiKey(null)).ok).toBe(false);

    const res = await listShipments(new Request("https://x.test/api/v1/shipments", { headers: { authorization: `Bearer ${key}` } }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { number: string }[] };
    expect(body.data.map((s) => s.number)).toEqual(["SH-00001"]);
    expect((await listShipments(new Request("https://x.test/api/v1/shipments"))).status).toBe(401);

    const made = await postInquiry(new Request("https://x.test/api/v1/inquiries", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ name: "Web", email: "web@x.test", mode: "AIR", origin: "DEL", destination: "FRA", cargo: "Parts", notify: false }) }));
    expect(made.status).toBe(201);
    expect((await withTenant(a.tenantId, (tx) => tx.inquiry.findFirstOrThrow())).source).toBe("API");
    const bad = await postInquiry(new Request("https://x.test/api/v1/inquiries", { method: "POST", headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ name: "" }) }));
    expect(bad.status).toBe(422);

    await withTenant(a.tenantId, (tx) => revokeApiKey(tx, ctx, row.id));
    expect((await authenticateApiKey(`Bearer ${key}`)).ok).toBe(false);
  });

  it("gives sell prices only, never costs", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: null };
    const { key } = await withTenant(t.tenantId, async (tx) => {
      await setTenantSetting(tx, t.tenantId, "defaultMarkupBp", 2000);
      await createRate(tx, ctx, { carrierId: null, mode: "OCEAN", origin: "Mundra", destination: "Jebel Ali", equipment: "20GP", basis: "PER_CONTAINER", currency: "USD", buyAmount: 50000, minAmount: 0, charges: [], transitDays: 4, validFrom: "", validTo: "", notes: "" });
      return createApiKey(tx, ctx, "Site");
    });
    const res = await listPrices(new Request("https://x.test/api/v1/prices?mode=ocean&origin=mundra&destination=jebel%20ali&containers=1", { headers: { authorization: `Bearer ${key}` } }));
    const body = (await res.json()) as { data: Record<string, unknown>[] };
    expect(body.data).toEqual([{ service: "20GP", currency: "USD", price_minor: 60000, transit_days: 4, valid_to: null }]);
    expect(JSON.stringify(body)).not.toContain("50000");
  });
});

describe("live tracking", () => {
  const secret = "whsec-test";
  const sign = (body: string) => createHmac("sha256", secret).update(body).digest("hex");

  it("verifies Terminal49 signatures over the raw body", () => {
    expect(verifyTerminal49Signature("{}", sign("{}"), secret)).toBe(true);
    expect(verifyTerminal49Signature("{} ", sign("{}"), secret)).toBe(false);
    expect(verifyTerminal49Signature("{}", null, secret)).toBe(false);
    expect(verifyTerminal49Signature("{}", sign("{}"), undefined)).toBe(false);
  });

  it("registers a number, respects the monthly limit, and turns events into history and status", async () => {
    process.env.TERMINAL49_API_KEY = "t49";
    process.env.TERMINAL49_WEBHOOK_SECRET = secret;
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    const s = await withTenant(t.tenantId, (tx) => createShipment(tx, ctx, shipment()));
    const calls: { url: string; body: string; auth: string }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body), auth: String((init.headers as Record<string, string>).authorization) });
      return new Response(JSON.stringify({ data: { id: `tr-${calls.length}`, type: "tracking_request", attributes: { status: "pending" } } }), { status: 201 });
    }) as unknown as typeof fetch;
    const sub = await withTenant(t.tenantId, (tx) => startTracking(tx, ctx, { shipmentId: s.id, numberType: "BOL", number: "maeu 123456789", scac: "MAEU" }, fake));
    expect(sub).toMatchObject({ number: "MAEU123456789", externalId: "tr-1", status: "PENDING" });
    expect(JSON.parse(calls[0]!.body).data.attributes).toMatchObject({ request_type: "bill_of_lading", request_number: "MAEU123456789", scac: "MAEU" });
    expect(calls[0]!.auth).toBe("Token t49");
    await expect(withTenant(t.tenantId, (tx) => startTracking(tx, ctx, { shipmentId: s.id, numberType: "BOL", number: "MAEU123456789" }, fake))).rejects.toThrow(/already/);
    await withTenant(t.tenantId, (tx) => setTenantSetting(tx, t.tenantId, "trackingMonthlyLimit", 1));
    await expect(withTenant(t.tenantId, (tx) => startTracking(tx, ctx, { shipmentId: s.id, numberType: "CONTAINER", number: "MSKU1234567" }, fake))).rejects.toThrow(/all 1/);

    const event = (name: string, extra: object[] = []) => ({ data: { type: "webhook_notification", attributes: { event: name } }, included: [{ id: "tr-1", type: "tracking_request", attributes: {} }, ...extra] });
    const departed = event("container.transport.vessel_departed", [{ id: "te1", type: "transport_event", attributes: { timestamp: "2026-05-02T10:00:00Z", container_number: "MSKU1234567" }, relationships: { location: { data: { id: "p1", type: "port" } } } }, { id: "p1", type: "port", attributes: { name: "Shanghai", locode: "CNSHA" } }]);
    expect(readNotification(departed)).toMatchObject({ trackingRequestId: "tr-1", text: "Vessel departed", location: "Shanghai CNSHA", container: "MSKU1234567" });

    const raw = JSON.stringify(departed);
    expect((await terminal49Webhook(new Request("https://x.test", { method: "POST", body: raw, headers: { "x-t49-webhook-signature": "bad" } }))).status).toBe(401);
    expect((await terminal49Webhook(new Request("https://x.test", { method: "POST", body: raw, headers: { "x-t49-webhook-signature": sign(raw) } }))).status).toBe(200);
    const after = await withTenant(t.tenantId, (tx) => tx.shipment.findUniqueOrThrow({ where: { id: s.id }, include: { events: { orderBy: { createdAt: "asc" } }, trackingSubscriptions: true } }));
    expect(after.status).toBe("IN_TRANSIT");
    expect(after.events.at(-1)).toMatchObject({ status: "IN_TRANSIT", location: "Shanghai CNSHA" });
    expect(after.trackingSubscriptions[0]!.status).toBe("ACTIVE");

    // An event that implies no status move is still recorded; an earlier-stage event never moves the status back.
    await applyTerminal49Notification(event("container.transport.full_in"));
    const later = await withTenant(t.tenantId, (tx) => tx.shipment.findUniqueOrThrow({ where: { id: s.id }, include: { events: true } }));
    expect(later.status).toBe("IN_TRANSIT");
    expect(later.events).toHaveLength(3);
    expect(await applyTerminal49Notification({ ...event("container.transport.vessel_arrived"), included: [{ id: "unknown", type: "tracking_request" }] })).toMatchObject({ note: "unknown tracking request" });
  });

  it("refuses air shipments and needs a key", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: null };
    const s = await withTenant(t.tenantId, (tx) => createShipment(tx, ctx, shipment({ mode: "AIR" })));
    await expect(withTenant(t.tenantId, (tx) => startTracking(tx, ctx, { shipmentId: s.id, numberType: "BOL", number: "X1234" }))).rejects.toThrow(/set up/);
    process.env.TERMINAL49_API_KEY = "k";
    await expect(withTenant(t.tenantId, (tx) => startTracking(tx, ctx, { shipmentId: s.id, numberType: "BOL", number: "X1234" }))).rejects.toThrow(/ocean/);
  });
});

describe("live rates", () => {
  it("reads the provider's answer, drops bad rows, and caches the question", async () => {
    process.env.LIVE_RATES_URL = "https://rates.example/hook";
    clearLiveRateCache();
    let calls = 0;
    const fake = (async () => {
      calls++;
      return new Response(JSON.stringify({ rates: [{ carrier: "CMA CGM", rate: 1450.5, currency: "USD", basis: "PER_CONTAINER", equipment: "40HC", transitDays: 21, charges: [{ name: "BAF", amount: 100, per: "UNIT" }] }, { carrier: "Broken" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const q = { mode: "OCEAN" as const, origin: "Shanghai", destination: "Rotterdam", equipment: "40HC", containers: 1 };
    const res = await fetchLiveRates(q, "USD", fake);
    expect(res.error).toBeNull();
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({ carrierName: "CMA CGM", rate: { buyAmount: 145050, origin: "Shanghai", charges: [{ name: "BAF", amount: 10000, per: "UNIT" }] } });
    expect((await fetchLiveRates(q, "USD", fake)).cached).toBe(true);
    expect(calls).toBe(1);
    const down = await fetchLiveRates({ ...q, origin: "Busan" }, "USD", (async () => new Response("no", { status: 503 })) as unknown as typeof fetch);
    expect(down.error).toMatch(/503/);
  });
});
