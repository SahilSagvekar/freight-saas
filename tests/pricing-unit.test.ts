import { describe, expect, it } from "vitest";
import { belowMinimumMargin, computeTotals, linesOf, marginBp, storedLines } from "@/lib/freight-billing";
import { toQuotePayload, emptyBillForm, billFormFrom } from "@/lib/billing-form";
import { airChargeable, billableQuantity, chargesOf, lclRevenueTons, placeMatches, quoteLinesFromRate, rateCost, sellFromCost, sellTotal, validOn } from "@/lib/rates";
import { toRatePayload, emptyRateForm } from "@/lib/rate-form";
import { rateSchema } from "@/lib/schemas";

const rate = { equipment: "40HC", basis: "PER_CONTAINER", buyAmount: 150000, minAmount: 0, currency: "USD", carrierName: "Maersk", charges: [{ name: "BAF", amount: 20000, per: "UNIT" }, { name: "Docs", amount: 5000, per: "SHIPMENT" }] };

describe("margins", () => {
  it("counts cost only on lines that have one and keeps cost in stored lines", () => {
    const t = computeTotals([{ description: "Freight", quantity: 2, unitPrice: 1000, unitCost: 800 }, { description: "Handling", quantity: 1, unitPrice: 500 }], 1000);
    expect(t.subtotal).toBe(2500);
    expect(t.cost).toBe(1600);
    expect(t.margin).toBe(400);
    expect(t.costed).toBe(1);
    expect(storedLines(t)).toEqual([{ description: "Freight", quantity: 2, unitPrice: 1000, unitCost: 800 }, { description: "Handling", quantity: 1, unitPrice: 500 }]);
    expect(linesOf(storedLines(t))[0]).toEqual({ description: "Freight", quantity: 2, unitPrice: 1000, unitCost: 800 });
  });

  it("judges the minimum margin on costed lines only, and not at all when off or uncosted", () => {
    const t = computeTotals([{ description: "Freight", quantity: 1, unitPrice: 1000, unitCost: 950 }], 0);
    expect(marginBp(1000, 950)).toBe(500);
    expect(belowMinimumMargin(t, 1000)).toBe(true);
    expect(belowMinimumMargin(t, 500)).toBe(false);
    expect(belowMinimumMargin(t, 0)).toBe(false);
    expect(belowMinimumMargin(computeTotals([{ description: "x", quantity: 1, unitPrice: 1 }], 0), 5000)).toBe(false);
  });

  it("reads an optional cost on the quote form and round-trips it", () => {
    const f = emptyBillForm({ customerName: "A", mode: "OCEAN", origin: "A", destination: "B", lines: [{ key: 1, description: "Freight", quantity: "1", unitPrice: "120.00", unitCost: "100" }, { key: 2, description: "Fee", quantity: "1", unitPrice: "10", unitCost: "" }] });
    const { payload, errors } = toQuotePayload(f, "USD", null);
    expect(errors).toEqual({});
    expect(payload.lines).toEqual([{ description: "Freight", quantity: 1, unitPrice: 12000, unitCost: 10000 }, { description: "Fee", quantity: 1, unitPrice: 1000, unitCost: null }]);
    expect(toQuotePayload({ ...f, lines: [{ ...f.lines[0]!, unitCost: "abc" }] }, "USD", null).errors["lines.0.unitCost"]).toBeTruthy();
    const back = billFormFrom({ customerName: "A", customerCompany: null, customerEmail: null, customerAddress: null, notes: null, taxBp: 0, currency: "USD", lines: [{ description: "F", quantity: 1, unitPrice: 12000, unitCost: 10000 }] });
    expect(back.lines[0]!.unitCost).toBe("100.00");
  });
});

describe("rates", () => {
  it("prices freight plus per-unit and per-shipment surcharges", () => {
    const c = rateCost(rate, 2);
    expect(c.freight).toBe(300000);
    expect(c.surcharges).toBe(45000);
    expect(c.total).toBe(345000);
    expect(c.lines.map((l) => l.quantity)).toEqual([2, 2, 1]);
  });

  it("applies the minimum charge as one line", () => {
    const c = rateCost({ ...rate, basis: "PER_CBM", buyAmount: 4000, minAmount: 10000, charges: [] }, 1.5);
    expect(c.minimumApplied).toBe(true);
    expect(c.lines).toEqual([{ description: "Maersk freight, 40HC (per CBM), minimum charge", quantity: 1, unitCost: 10000 }]);
  });

  it("marks up every line and keeps the cost on it", () => {
    const lines = quoteLinesFromRate(rate, 1, 1000);
    expect(lines[0]).toMatchObject({ unitCost: 150000, unitPrice: 165000 });
    expect(sellTotal(lines)).toBe(sellFromCost(150000, 1000) + sellFromCost(20000, 1000) + sellFromCost(5000, 1000));
    expect(() => rateCost(rate, 0)).toThrow();
  });

  it("matches places loosely and by UN/LOCODE", () => {
    expect(placeMatches("Nhava Sheva (INNSA)", "nhava sheva")).toBe(true);
    expect(placeMatches("Nhava Sheva (INNSA)", "INNSA")).toBe(true);
    expect(placeMatches("Jebel Ali", "Jebel Ali, Dubai")).toBe(true);
    expect(placeMatches("Shanghai", "Rotterdam")).toBe(false);
  });

  it("works out billable quantities per basis", () => {
    expect(airChargeable(100, 1)).toBe(166.7);
    expect(lclRevenueTons(500, 0.3)).toBe(1);
    expect(lclRevenueTons(2500, 1.2)).toBe(2.5);
    expect(billableQuantity("PER_KG", { kg: 100, cbm: 1 }, "AIR")).toBe(166.7);
    expect(billableQuantity("PER_CONTAINER", { kg: 100 }, "OCEAN")).toBeNull();
    expect(billableQuantity("PER_SHIPMENT", {}, "GROUND")).toBe(1);
  });

  it("checks validity with open ends", () => {
    const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
    expect(validOn({ validFrom: null, validTo: null }, "2026-01-01")).toBe(true);
    expect(validOn({ validFrom: d("2026-02-01"), validTo: null }, "2026-01-31")).toBe(false);
    expect(validOn({ validFrom: null, validTo: d("2026-01-31") }, "2026-01-31")).toBe(true);
    expect(validOn({ validFrom: null, validTo: d("2026-01-31") }, "2026-02-01")).toBe(false);
  });

  it("drops malformed surcharges", () => {
    expect(chargesOf([{ name: "ok", amount: 1, per: "UNIT" }, { name: "neg", amount: -1 }, null, "x"])).toEqual([{ name: "ok", amount: 1, per: "UNIT" }]);
  });

  it("turns the rate form into a valid payload", () => {
    const { payload, errors } = toRatePayload(emptyRateForm({ mode: "OCEAN", origin: "A", destination: "B", equipment: "20GP", buyAmount: "1,200", charges: [{ key: 1, name: "THC", amount: "150", per: "SHIPMENT" }] }), "USD");
    expect(errors).toEqual({});
    expect(payload.basis).toBe("PER_CONTAINER");
    expect(rateSchema.safeParse(payload).success).toBe(true);
    expect(rateSchema.safeParse({ ...payload, validFrom: "2026-03-01", validTo: "2026-02-01" }).success).toBe(false);
  });
});

import { parseTemplateRows, readAmount, readDay, rowsFromAi, templateColumns, TEMPLATE_EXAMPLE, TEMPLATE_HEADERS } from "@/lib/rate-sheet";
import { readRfqCode, rfqCode } from "@/lib/rfq-code";

describe("rate sheets", () => {
  const defaults = { currency: "USD", mode: null, carrierName: null };

  it("reads the template exactly, surcharge columns included", () => {
    const rows = parseTemplateRows([[...TEMPLATE_HEADERS], [...TEMPLATE_EXAMPLE]], defaults)!;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.errors).toEqual([]);
    expect(rows[0]!.carrierName).toBe("Maersk");
    expect(rows[0]!.rate).toMatchObject({ mode: "OCEAN", equipment: "40HC", basis: "PER_CONTAINER", buyAmount: 125000, transitDays: 6, validFrom: "2026-01-01", validTo: "2026-03-31" });
    expect(rows[0]!.rate.charges).toEqual([{ name: "BAF", amount: 15000, per: "UNIT" }, { name: "Documentation", amount: 4500, per: "SHIPMENT" }]);
  });

  it("recognises common header names and skips a title row", () => {
    expect(templateColumns(["POL", "POD", "Ocean Freight"])).toMatchObject({ origin: 0, destination: 1, rate: 2 });
    expect(templateColumns(["Something", "Else"])).toBeNull();
    const rows = parseTemplateRows([["ACME LINE TARIFF Q1"], ["POL", "POD", "Container", "Rate", "Validity"], ["Mundra", "Jebel Ali", "20GP", "USD 850", "31/03/2026"], ["", "", "", "", ""]], { ...defaults, carrierName: "Acme" })!;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.rate).toMatchObject({ mode: "OCEAN", buyAmount: 85000, validTo: "2026-03-31" });
    expect(rows[0]!.carrierName).toBe("Acme");
  });

  it("flags rows it can't use instead of guessing", () => {
    const [row] = parseTemplateRows([["Origin", "Destination", "Rate", "Equipment"], ["Delhi", "Frankfurt", "", "General cargo"]], defaults)!;
    expect(row!.errors.join(" ")).toMatch(/No rate|Mode unknown/);
  });

  it("reads amounts and dates the way sheets write them", () => {
    expect(readAmount("1,250.00")).toBe("1250.00");
    expect(readAmount("1.250,50")).toBe("1250.50");
    expect(readAmount("USD 900")).toBe("900");
    expect(readDay("2026-02-28T00:00")).toBe("2026-02-28");
    expect(readDay("46112")).toBe("2026-03-31");
    expect(readDay("5/1/26")).toBe("2026-01-05");
    expect(readDay("nonsense")).toBe("");
  });

  it("takes AI output defensively", () => {
    const { rows, warnings } = rowsFromAi({ rates: [{ origin: "Shanghai", destination: "Felixstowe", equipment: "40HC", rate: 2100.5, currency: "usd", charges: [{ name: "THC", amount: 120, per: "SHIPMENT" }, { name: "", amount: 5 }] }, null], warnings: ["Row 9 unclear", 3] }, defaults);
    expect(warnings).toEqual(["Row 9 unclear"]);
    expect(rows[0]!.errors).toEqual([]);
    expect(rows[0]!.rate).toMatchObject({ currency: "USD", buyAmount: 210050, charges: [{ name: "THC", amount: 12000, per: "SHIPMENT" }] });
    expect(rows[1]!.errors.length).toBeGreaterThan(0);
    expect(rowsFromAi("garbage", defaults).rows).toEqual([]);
  });
});

describe("rate request links", () => {
  it("round-trip and refuse tampering", () => {
    const id = "6f1c1a9e-7c1b-4f6b-9d3a-1234567890ab";
    const code = rfqCode(id);
    expect(readRfqCode(code)).toBe(id);
    expect(readRfqCode(code.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).toBeNull();
    expect(readRfqCode(code.replace("RQ1", "HS1"))).toBeNull();
    expect(readRfqCode("RQ1.not-a-uuid.sig")).toBeNull();
  });
});
