import { afterAll, describe, expect, it } from "vitest";
import { closeDb, withTenant } from "@/db";
import type { QuoteInput, RateInput } from "@/lib/schemas";
import { instantOptions, markupFor } from "@/server/pricing";
import { createQuote, setQuoteStatus } from "@/server/quotes";
import { archiveRate, createRate, expiringRates, saveCarrier, searchRates } from "@/server/rates";
import { setTenantSetting } from "@/server/shared";
import { makeTenant } from "./helpers";

afterAll(closeDb);

const rate = (over: Partial<RateInput> = {}): RateInput => ({ carrierId: null, mode: "OCEAN", origin: "Nhava Sheva (INNSA)", destination: "Jebel Ali", equipment: "40HC", basis: "PER_CONTAINER", currency: "USD", buyAmount: 100000, minAmount: 0, charges: [], transitDays: 5, validFrom: "", validTo: "", notes: "", ...over });

describe("rates", () => {
  it("are private to their operator", async () => {
    const a = await makeTenant("Alpha");
    const b = await makeTenant("Bravo");
    await withTenant(a.tenantId, (tx) => createRate(tx, { tenantId: a.tenantId, actorId: null }, rate()));
    expect(await withTenant(b.tenantId, (tx) => tx.rate.findMany())).toEqual([]);
    expect(await withTenant(b.tenantId, (tx) => tx.carrier.findMany())).toEqual([]);
    await expect(withTenant(b.tenantId, (tx) => createRate(tx, { tenantId: a.tenantId, actorId: null }, rate()))).rejects.toThrow();
  });

  it("searches a lane loosely, hides expired and archived ones, and prices cheapest first", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    const { cheap, dear } = await withTenant(t.tenantId, async (tx) => {
      const msc = await saveCarrier(tx, ctx, null, { name: "MSC", kind: "CARRIER", mode: "OCEAN", code: "msc", email: "Rates@MSC.test", contactName: "", phone: "", notes: "" });
      const one = await saveCarrier(tx, ctx, null, { name: "ONE", kind: "CARRIER", mode: "OCEAN", code: "", email: "", contactName: "", phone: "", notes: "" });
      const cheap = await createRate(tx, ctx, rate({ carrierId: msc.id, buyAmount: 90000, charges: [{ name: "BAF", amount: 10000, per: "UNIT" }] }));
      const dear = await createRate(tx, ctx, rate({ carrierId: one.id, buyAmount: 120000 }));
      await createRate(tx, ctx, rate({ buyAmount: 1, validTo: "2025-01-01" }));
      const gone = await createRate(tx, ctx, rate({ buyAmount: 2 }));
      await archiveRate(tx, ctx, gone.id);
      await createRate(tx, ctx, rate({ destination: "Rotterdam", buyAmount: 3 }));
      return { cheap, dear };
    });
    const found = await withTenant(t.tenantId, (tx) => searchRates(tx, { mode: "OCEAN", origin: "nhava sheva", destination: "jebel ali", on: "2026-06-01" }));
    expect(found.map((r) => r.id).sort()).toEqual([cheap.id, dear.id].sort());
    expect(found.find((r) => r.id === cheap.id)?.carrier?.name).toBe("MSC");

    const options = await withTenant(t.tenantId, (tx) => instantOptions(tx, { mode: "OCEAN", origin: "INNSA", destination: "Jebel Ali", cargo: { containers: 2 }, markupBp: 1000, today: "2026-06-01" }));
    expect(options.map((o) => o.rate.id)).toEqual([cheap.id, dear.id]);
    expect(options[0]).toMatchObject({ quantity: 2, cost: 200000, sell: 220000, margin: 20000 });
    // No container count: per-container rates can't be priced.
    expect(await withTenant(t.tenantId, (tx) => instantOptions(tx, { mode: "OCEAN", origin: "INNSA", destination: "Jebel Ali", cargo: { kg: 500 }, markupBp: 0, today: "2026-06-01" }))).toEqual([]);
  });

  it("lists rates about to run out", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: null };
    await withTenant(t.tenantId, async (tx) => {
      await createRate(tx, ctx, rate({ validTo: "2026-06-05" }));
      await createRate(tx, ctx, rate({ validTo: "2026-09-01" }));
    });
    expect(await withTenant(t.tenantId, (tx) => expiringRates(tx, "2026-06-01", 7))).toHaveLength(1);
  });
});

describe("quote margins", () => {
  const quote = (over: Partial<QuoteInput> = {}): QuoteInput => ({ customerName: "Priya", customerCompany: "", customerEmail: "", customerAddress: "", mode: "OCEAN", origin: "A", destination: "B", validUntil: "", currency: "USD", taxBp: 0, lines: [{ description: "Freight", quantity: 1, unitPrice: 1000, unitCost: 950 }], notes: "", ...over });

  it("stores cost and creator, and blocks sending under the minimum margin", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    const q = await withTenant(t.tenantId, (tx) => createQuote(tx, ctx, quote()));
    expect(q.costTotal).toBe(950);
    expect(q.createdBy).toBe(t.ownerUserId);
    expect(q.officeId).toBeNull();
    await withTenant(t.tenantId, (tx) => setTenantSetting(tx, t.tenantId, "minMarginBp", 1000));
    const blocked = await withTenant(t.tenantId, (tx) => setQuoteStatus(tx, ctx, q.id, "SENT"));
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toContain("5%");
    const fine = await withTenant(t.tenantId, (tx) => createQuote(tx, ctx, quote({ lines: [{ description: "Freight", quantity: 1, unitPrice: 1000, unitCost: 800 }] })));
    expect((await withTenant(t.tenantId, (tx) => setQuoteStatus(tx, ctx, fine.id, "SENT"))).ok).toBe(true);
    const uncosted = await withTenant(t.tenantId, (tx) => createQuote(tx, ctx, quote({ lines: [{ description: "Freight", quantity: 1, unitPrice: 1000 }] })));
    expect((await withTenant(t.tenantId, (tx) => setQuoteStatus(tx, ctx, uncosted.id, "SENT"))).ok).toBe(true);
  });

  it("uses the office markup over the workspace default", async () => {
    const t = await makeTenant("Alpha");
    expect(await withTenant(t.tenantId, (tx) => markupFor(tx, null))).toBe(1500);
    expect(await withTenant(t.tenantId, (tx) => markupFor(tx, { markupBp: 800 }))).toBe(800);
  });
});
