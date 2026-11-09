import { afterAll, describe, expect, it } from "vitest";
import { closeDb, withTenant } from "@/db";
import type { FreightInvoiceInput, QuoteInput } from "@/lib/schemas";
import { createBooking, usedCapacity, usedCapacityMany } from "@/server/bookings";
import { createFreightInvoice, freightDashboardCounts, receivables } from "@/server/freight-invoices";
import { createQuote, quoteCounts, setQuoteStatus } from "@/server/quotes";
import { inquiryCounts } from "@/server/inquiries";
import { shipmentCounts } from "@/server/shipments";
import { makeOperation, makeTenant } from "./helpers";

afterAll(closeDb);

const lines = [{ description: "Ocean freight", quantity: 2, unitPrice: 50000 }];
const quote = (): QuoteInput => ({ customerName: "Priya", customerCompany: "", customerEmail: "", customerAddress: "", mode: "OCEAN", origin: "A", destination: "B", validUntil: "", currency: "USD", taxBp: 0, lines, notes: "" });
const invoice = (dueOn: string): FreightInvoiceInput => ({ customerName: "Priya", customerCompany: "", customerEmail: "", customerAddress: "", reference: "", issuedOn: "2026-05-01", dueOn, currency: "USD", taxBp: 0, lines, notes: "" });

describe("freightDashboardCounts (one query) matches the individual count queries", () => {
  it("returns the same numbers, and nothing from another operator", async () => {
    const a = await makeTenant("Alpha");
    const b = await makeTenant("Bravo");
    const ctx = { tenantId: a.tenantId, actorId: a.ownerUserId };
    await withTenant(a.tenantId, async (tx) => {
      const q1 = await createQuote(tx, ctx, quote());
      await createQuote(tx, ctx, quote());
      await setQuoteStatus(tx, ctx, q1.id, "SENT");
      await createFreightInvoice(tx, ctx, invoice("2026-05-15")); // overdue on 2026-06-01
      await createFreightInvoice(tx, ctx, invoice("2026-12-31")); // not yet due
    });
    await withTenant(b.tenantId, (tx) => createFreightInvoice(tx, { tenantId: b.tenantId, actorId: null }, invoice("2026-05-15")));

    const today = "2026-06-01";
    const one = await withTenant(a.tenantId, (tx) => freightDashboardCounts(tx, "USD", today));
    const many = await withTenant(a.tenantId, async (tx) => ({
      inquiries: await inquiryCounts(tx),
      quotes: await quoteCounts(tx),
      shipments: await shipmentCounts(tx),
      owed: await receivables(tx, "USD", today),
    }));

    expect(one.quotes).toEqual({ DRAFT: 1, SENT: 1 });
    expect(one.quotes.DRAFT).toBe(many.quotes.DRAFT);
    expect(one.quotes.SENT).toBe(many.quotes.SENT);
    expect(one.inquiries.NEW ?? 0).toBe(many.inquiries.NEW);
    expect(Object.values(one.shipments).reduce((x, y) => x + y, 0)).toBe(many.shipments.all);
    expect(Number(one.owed.count)).toBe(many.owed.count);
    expect(Number(one.owed.amount)).toBe(many.owed.amount);
    expect(Number(one.owed.overdueCount)).toBe(many.owed.overdueCount);
    expect(Number(one.owed.overdueAmount)).toBe(many.owed.overdueAmount);
    expect(many.owed.overdueCount).toBe(1);
  });

  it("is all zeros for an empty operator", async () => {
    const t = await makeTenant("Empty");
    const r = await withTenant(t.tenantId, (tx) => freightDashboardCounts(tx, "USD", "2026-06-01"));
    expect(r.inquiries).toEqual({});
    expect(Number(r.owed.count)).toBe(0);
    expect(Number(r.owed.amount)).toBe(0);
  });
});

describe("usedCapacityMany matches usedCapacity", () => {
  it("counts only confirmed bookings, per voyage, in one query", async () => {
    const op = await makeOperation();
    await withTenant(op.tenantId, (tx) =>
      createBooking(tx, { ...op.ctx, source: "ONLINE" as const }, { voyageId: op.voyage.id, contactName: "Maria", lines: [{ itemTypeId: op.type("Adult").id, quantity: 3 }, { itemTypeId: op.type("Car").id, quantity: 1, attributes: { plate: "ABC 123" } }] }),
    );
    const { single, many } = await withTenant(op.tenantId, async (tx) => ({
      single: await usedCapacity(tx, op.voyage.id),
      many: await usedCapacityMany(tx, [op.voyage.id, "00000000-0000-4000-8000-000000000000"]),
    }));
    expect(many.get(op.voyage.id)).toEqual(single);
    expect(single.PASSENGER).toBe(3);
    expect(many.get("00000000-0000-4000-8000-000000000000")).toEqual({ PASSENGER: 0, VEHICLE: 0, CARGO: 0 });
    expect((await withTenant(op.tenantId, (tx) => usedCapacityMany(tx, []))).size).toBe(0);
  });
});
