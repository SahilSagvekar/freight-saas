import { afterAll, describe, expect, it } from "vitest";
import { adminDb, closeDb, withTenant } from "@/db";
import type { QuoteInput, ShipmentInput } from "@/lib/schemas";
import { freightAnalytics } from "@/server/analytics";
import { createFreightInvoice } from "@/server/freight-invoices";
import { assignMemberOffice, saveOffice } from "@/server/offices";
import { applyPortalSetup, authenticatePortal, describePortalSetup, invitePortalUser, issuePortalLink, portalInvoices, portalQuotes, portalShipments, respondToQuote } from "@/server/portal";
import { createQuote, setQuoteStatus } from "@/server/quotes";
import { createRateRequest } from "@/server/rate-requests";
import { createShipment } from "@/server/shipments";
import { makeTenant } from "./helpers";

afterAll(closeDb);

const quote = (over: Partial<QuoteInput> = {}): QuoteInput => ({ customerName: "Priya", customerCompany: "Acme", customerEmail: "priya@acme.test", customerAddress: "", mode: "OCEAN", origin: "Mundra", destination: "Jebel Ali", validUntil: "", currency: "USD", taxBp: 0, lines: [{ description: "Freight", quantity: 1, unitPrice: 1000, unitCost: 700 }], notes: "", ...over });
const party = (name: string, email = "") => ({ name, address: "1 Road", phone: "", email, taxId: "" });
const shipment = (over: Partial<ShipmentInput> = {}): ShipmentInput => ({ mode: "OCEAN", customerRef: "", shipper: party("Acme", "Priya@Acme.test"), consignee: party("Bolt"), notifyParty: null, origin: "A", destination: "B", incoterm: "", carrier: "", vesselOrFlight: "", voyageNo: "", masterNo: "", houseNo: "", containerNo: "", sealNo: "", etd: "", eta: "", goods: "Tiles", marks: "", currency: "USD", notes: "", packages: [{ quantity: 1, packageType: "Pallet", description: "x", lengthCm: null, widthCm: null, heightCm: null, grossWeightKg: 10, marks: "", hsCode: "", declaredValue: null }], ...over });

describe("customer portal", () => {
  it("invites, sets a password once, signs in, and shows only the customer's own documents", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    const user = await withTenant(t.tenantId, (tx) => invitePortalUser(tx, ctx, { name: "Priya", email: "Priya@Acme.test", company: "Acme" }));
    expect(user.email).toBe("priya@acme.test");
    await expect(withTenant(t.tenantId, (tx) => tx.portalUser.findMany({ select: { passwordHash: true } }))).rejects.toThrow();

    const link = await issuePortalLink(user.id, "https://app.test", "alpha");
    const token = new URL(link).searchParams.get("token")!;
    expect((await describePortalSetup(token))?.email).toBe("priya@acme.test");
    expect(await authenticatePortal(t.tenantId, "priya@acme.test", "whatever-123")).toBeNull();
    const set = await applyPortalSetup(token, "a-good-password-1");
    expect(set.ok).toBe(true);
    expect((await applyPortalSetup(token, "another-password-2")).ok).toBe(false);
    expect(await authenticatePortal(t.tenantId, "PRIYA@acme.test", "a-good-password-1")).toEqual({ pid: user.id });
    expect(await authenticatePortal(t.tenantId, "priya@acme.test", "wrong-password-x")).toBeNull();

    const { mine, draft } = await withTenant(t.tenantId, async (tx) => {
      const mine = await createQuote(tx, ctx, quote());
      await setQuoteStatus(tx, ctx, mine.id, "SENT");
      const draft = await createQuote(tx, ctx, quote());
      await createQuote(tx, ctx, quote({ customerEmail: "other@x.test" }));
      await createShipment(tx, ctx, shipment());
      await createShipment(tx, ctx, shipment({ shipper: party("Other", "o@x.test") }));
      await createFreightInvoice(tx, ctx, { customerName: "Priya", customerCompany: "", customerEmail: "priya@acme.test", customerAddress: "", reference: "", issuedOn: "2026-05-01", dueOn: "2026-05-15", currency: "USD", taxBp: 0, lines: [{ description: "x", quantity: 1, unitPrice: 100 }], notes: "" });
      return { mine, draft };
    });
    const me = { pid: user.id, tenantId: t.tenantId, email: "priya@acme.test", name: "Priya", company: "Acme" };
    const seen = await withTenant(t.tenantId, async (tx) => ({ quotes: await portalQuotes(tx, me.email), shipments: await portalShipments(tx, me.email), invoices: await portalInvoices(tx, me.email) }));
    expect(seen.quotes.map((q) => q.id)).toEqual([mine.id]);
    expect(seen.shipments).toHaveLength(1);
    expect(seen.invoices).toHaveLength(1);

    expect((await withTenant(t.tenantId, (tx) => respondToQuote(tx, me, draft.id, true, "2026-06-01"))).ok).toBe(false);
    expect((await withTenant(t.tenantId, (tx) => respondToQuote(tx, me, mine.id, true, "2026-06-01"))).ok).toBe(true);
    expect((await withTenant(t.tenantId, (tx) => tx.quote.findUniqueOrThrow({ where: { id: mine.id } }))).status).toBe("ACCEPTED");
    expect((await withTenant(t.tenantId, (tx) => respondToQuote(tx, me, mine.id, false, "2026-06-01"))).ok).toBe(false);
  });

  it("won't accept an expired quote, and logins don't cross operators", async () => {
    const a = await makeTenant("Alpha");
    const b = await makeTenant("Bravo");
    const ctx = { tenantId: a.tenantId, actorId: null };
    const q = await withTenant(a.tenantId, async (tx) => {
      const q = await createQuote(tx, ctx, quote({ validUntil: "2026-01-31" }));
      await setQuoteStatus(tx, ctx, q.id, "SENT");
      return q;
    });
    const me = { pid: "x", tenantId: a.tenantId, email: "priya@acme.test", name: "P", company: null };
    const res = await withTenant(a.tenantId, (tx) => respondToQuote(tx, me, q.id, true, "2026-02-01"));
    expect(res.ok).toBe(false);
    const u = await withTenant(a.tenantId, (tx) => invitePortalUser(tx, ctx, { name: "P", email: "p@x.test", company: "" }));
    await applyPortalSetup(new URL(await issuePortalLink(u.id, "https://x", "a")).searchParams.get("token")!, "a-good-password-1");
    expect(await authenticatePortal(b.tenantId, "p@x.test", "a-good-password-1")).toBeNull();
    expect(await withTenant(b.tenantId, (tx) => portalQuotes(tx, "priya@acme.test"))).toEqual([]);
  });
});

describe("offices", () => {
  it("scope quotes, shipments, invoices and rate requests to the office, and default new rows to it", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    const { dxb, bom } = await withTenant(t.tenantId, async (tx) => ({
      dxb: await saveOffice(tx, ctx, null, { name: "Dubai", code: "dxb", kind: "OFFICE", country: "", email: "", markupBp: 800 }),
      bom: await saveOffice(tx, ctx, null, { name: "Mumbai agent", code: "", kind: "AGENT", country: "", email: "", markupBp: null }),
    }));
    const hq = await withTenant(t.tenantId, (tx) => createQuote(tx, ctx, quote()));
    const inDubai = await withTenant({ tenantId: t.tenantId, officeId: dxb.id }, async (tx) => ({
      quote: await createQuote(tx, ctx, quote()),
      shipment: await createShipment(tx, ctx, shipment()),
      request: await createRateRequest(tx, ctx, { mode: "OCEAN", origin: "A", destination: "B", cargo: "x", equipment: "", quantity: null, weightKg: null, volumeCbm: null, readyOn: "", replyBy: "", notes: "", inquiryId: null, recipients: [{ carrierId: null, name: "C", email: "c@x.test" }] }),
    }));
    expect(inDubai.quote.officeId).toBe(dxb.id);
    expect(inDubai.shipment.officeId).toBe(dxb.id);
    expect(hq.officeId).toBeNull();

    const dubaiSees = await withTenant({ tenantId: t.tenantId, officeId: dxb.id }, async (tx) => ({ quotes: await tx.quote.findMany(), shipments: await tx.shipment.count(), requests: await tx.rateRequest.count() }));
    expect(dubaiSees.quotes.map((q) => q.id)).toEqual([inDubai.quote.id]);
    expect(dubaiSees).toMatchObject({ shipments: 1, requests: 1 });
    const mumbaiSees = await withTenant({ tenantId: t.tenantId, officeId: bom.id }, async (tx) => ({ quotes: await tx.quote.count(), shipments: await tx.shipment.count(), requests: await tx.rateRequest.count() }));
    expect(mumbaiSees).toEqual({ quotes: 0, shipments: 0, requests: 0 });
    expect(await withTenant(t.tenantId, (tx) => tx.quote.count())).toBe(2);
    // An office can't write into another office's (or head office's) rows.
    await expect(withTenant({ tenantId: t.tenantId, officeId: bom.id }, (tx) => tx.quote.create({ data: { tenantId: t.tenantId, quoteNo: 999, customerName: "x", mode: "OCEAN", origin: "a", destination: "b", currency: "USD", lines: [], subtotal: 0, taxTotal: 0, total: 0, officeId: dxb.id } }))).rejects.toThrow();
    const res = await withTenant({ tenantId: t.tenantId, officeId: bom.id }, (tx) => tx.quote.updateMany({ where: { id: hq.id }, data: { notes: "hacked" } }));
    expect(res.count).toBe(0);

    const a = await withTenant(t.tenantId, (tx) => freightAnalytics(tx, { from: new Date(Date.now() - 86_400_000), to: new Date(Date.now() + 86_400_000) }));
    expect(a.offices.map((o) => [o.name, o.quotes]).sort()).toEqual([["Dubai", 1], ["Head office", 1]]);
  });

  it("assigns people to offices but won't let an owner lock themselves in one", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    const office = await withTenant(t.tenantId, (tx) => saveOffice(tx, ctx, null, { name: "Dubai", code: "", kind: "OFFICE", country: "", email: "", markupBp: null }));
    const mid = (await adminDb().membership.findFirstOrThrow({ where: { tenantId: t.tenantId, userId: t.ownerUserId } })).id;
    const res = await withTenant(t.tenantId, (tx) => assignMemberOffice(tx, ctx, mid, office.id));
    expect(res.ok).toBe(false);
  });
});

describe("analytics", () => {
  it("counts the funnel, win rate, margins per currency, lanes and people", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    await withTenant(t.tenantId, async (tx) => {
      const won = await createQuote(tx, ctx, quote());
      await setQuoteStatus(tx, ctx, won.id, "ACCEPTED");
      const lost = await createQuote(tx, ctx, quote());
      await setQuoteStatus(tx, ctx, lost.id, "REJECTED");
      const eur = await createQuote(tx, ctx, quote({ currency: "EUR", origin: "Hamburg" }));
      await setQuoteStatus(tx, ctx, eur.id, "ACCEPTED");
      await createQuote(tx, ctx, quote());
    });
    const a = await withTenant(t.tenantId, (tx) => freightAnalytics(tx, { from: new Date(Date.now() - 86_400_000), to: new Date(Date.now() + 86_400_000) }));
    expect(a.funnel).toMatchObject({ created: 4, sent: 3, accepted: 2, rejected: 1, winRateBp: 6667, acceptedValue: { USD: 1000, EUR: 1000 }, acceptedMargin: { USD: 300, EUR: 300 } });
    expect(a.lanes[0]).toMatchObject({ quotes: 3, accepted: 1, winRateBp: 5000 });
    expect(a.people).toHaveLength(1);
    expect(a.people[0]).toMatchObject({ quotes: 4, accepted: 2, rejected: 1 });
  });
});
