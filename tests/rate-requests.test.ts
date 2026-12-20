import { afterAll, describe, expect, it } from "vitest";
import { closeDb, withTenant } from "@/db";
import { TEMPLATE_EXAMPLE, TEMPLATE_HEADERS } from "@/lib/rate-sheet";
import type { RateRequestInput } from "@/lib/schemas";
import { createRateRequest, loadPublicRfq, recordReply, replyTotal, saveReplyAsRate, setRateRequestStatus } from "@/server/rate-requests";
import { importSheet, parseUpload, readUpload, saveParsedSheet } from "@/server/rate-sheets";
import { createRate } from "@/server/rates";
import { makeTenant } from "./helpers";

afterAll(closeDb);

const request = (over: Partial<RateRequestInput> = {}): RateRequestInput => ({ mode: "OCEAN", origin: "Mundra", destination: "Jebel Ali", cargo: "Tiles", equipment: "40HC", quantity: 2, weightKg: null, volumeCbm: null, readyOn: "", replyBy: "", notes: "", inquiryId: null, recipients: [{ carrierId: null, name: "Acme Line", email: "Pricing@Acme.test" }, { carrierId: null, name: "Dupe", email: "pricing@acme.test" }, { carrierId: null, name: "Bolt", email: "rates@bolt.test" }], ...over });

describe("rate requests", () => {
  it("creates one recipient per email, takes replies, compares and saves them as rates", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    const req = await withTenant(t.tenantId, (tx) => createRateRequest(tx, ctx, request()));
    expect(req.recipients.map((r) => r.email).sort()).toEqual(["pricing@acme.test", "rates@bolt.test"]);
    const acme = req.recipients.find((r) => r.email === "pricing@acme.test")!;

    const pub = await loadPublicRfq(acme.id);
    expect(pub?.operator).toBe(t.name);
    expect(pub?.request.details).toContain("Equipment: 40HC × 2");

    const reply = { decline: false as const, currency: "USD", basis: "PER_CONTAINER" as const, amount: 90000, charges: [{ name: "THC", amount: 15000, per: "SHIPMENT" as const }], transitDays: 4, validTo: "2026-12-31", notes: "Weekly" };
    expect((await withTenant(t.tenantId, (tx) => recordReply(tx, acme.id, reply))).ok).toBe(true);
    const stored = await withTenant(t.tenantId, (tx) => tx.rateRequestRecipient.findUniqueOrThrow({ where: { id: acme.id } }));
    expect(stored.status).toBe("REPLIED");
    expect(replyTotal(req, stored)).toBe(195000);

    const saved = await withTenant(t.tenantId, (tx) => saveReplyAsRate(tx, ctx, acme.id));
    expect(saved.ok).toBe(true);
    const again = await withTenant(t.tenantId, (tx) => saveReplyAsRate(tx, ctx, acme.id));
    expect(again).toEqual(saved);
    const rate = await withTenant(t.tenantId, (tx) => tx.rate.findUniqueOrThrow({ where: { id: (saved as { rateId: string }).rateId }, include: { carrier: true } }));
    expect(rate).toMatchObject({ source: "REQUEST", buyAmount: 90000, basis: "PER_CONTAINER", origin: "Mundra" });
    expect(rate.carrier?.name).toBe("Acme Line");

    const bolt = req.recipients.find((r) => r.email === "rates@bolt.test")!;
    expect((await withTenant(t.tenantId, (tx) => saveReplyAsRate(tx, ctx, bolt.id))).ok).toBe(false);
    await withTenant(t.tenantId, (tx) => setRateRequestStatus(tx, ctx, req.id, "CLOSED"));
    const late = await withTenant(t.tenantId, (tx) => recordReply(tx, bolt.id, { decline: true, notes: "" }));
    expect(late.ok).toBe(false);
  });

  it("keeps requests and replies private to their operator", async () => {
    const a = await makeTenant("Alpha");
    const b = await makeTenant("Bravo");
    const req = await withTenant(a.tenantId, (tx) => createRateRequest(tx, { tenantId: a.tenantId, actorId: null }, request()));
    expect(await withTenant(b.tenantId, (tx) => tx.rateRequest.findMany())).toEqual([]);
    expect(await withTenant(b.tenantId, (tx) => tx.rateRequestRecipient.findMany())).toEqual([]);
    const r = await withTenant(b.tenantId, (tx) => recordReply(tx, req.recipients[0]!.id, { decline: true, notes: "" }));
    expect(r.ok).toBe(false);
  });
});

describe("rate sheets", () => {
  it("reads a template CSV, imports chosen rows and supersedes the carrier's older lane rates", async () => {
    const t = await makeTenant("Alpha");
    const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
    const csv = [TEMPLATE_HEADERS.join(","), TEMPLATE_EXAMPLE.join(","), "Maersk,OCEAN,Mundra,Jebel Ali,20GP,PER_CONTAINER,USD,700,,5,,,,,", "Maersk,OCEAN,Mundra,,20GP,,USD,700,,,,,,,"].join("\n");
    const upload = await readUpload("maersk.csv", "text/csv", Buffer.from(csv));
    const parsed = await parseUpload(upload, { currency: "USD", mode: null, carrierName: null });
    expect(parsed.method).toBe("TEMPLATE");
    expect(parsed.rows.map((r) => r.errors.length === 0)).toEqual([true, true, false]);

    const old = await withTenant(t.tenantId, async (tx) => {
      const maersk = await tx.carrier.create({ data: { tenantId: t.tenantId, name: "Maersk" } });
      return createRate(tx, ctx, { carrierId: maersk.id, mode: "OCEAN", origin: "Nhava Sheva (INNSA)", destination: "Jebel Ali (AEJEA)", equipment: "40HC", basis: "PER_CONTAINER", currency: "USD", buyAmount: 1, minAmount: 0, charges: [], transitDays: null, validFrom: "", validTo: "", notes: "" });
    });
    const sheet = await withTenant(t.tenantId, (tx) => saveParsedSheet(tx, ctx, { filename: "maersk.csv", carrierId: null, result: parsed }));
    const res = await withTenant(t.tenantId, (tx) => importSheet(tx, ctx, sheet.id, { rowIndexes: [0, 1, 2, 99], carrierId: null, replace: true }));
    expect(res).toEqual({ ok: true, imported: 2, archived: 1 });
    const rates = await withTenant(t.tenantId, (tx) => tx.rate.findMany({ where: { active: true }, include: { carrier: true } }));
    expect(rates).toHaveLength(2);
    expect(rates.every((r) => r.carrier?.name === "Maersk" && r.source === "SHEET" && r.sheetId === sheet.id)).toBe(true);
    expect((await withTenant(t.tenantId, (tx) => tx.rate.findUniqueOrThrow({ where: { id: old.id } }))).active).toBe(false);
    expect((await withTenant(t.tenantId, (tx) => importSheet(tx, ctx, sheet.id, { rowIndexes: [0], carrierId: null, replace: false }))).ok).toBe(false);
    expect(await withTenant(t.tenantId, (tx) => tx.carrier.count())).toBe(1);
  });

  it("asks for the template when the layout is unknown and no AI is set up", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const upload = await readUpload("x.csv", "text/csv", Buffer.from("foo,bar\n1,2"));
    await expect(parseUpload(upload, { currency: "USD", mode: null, carrierName: null })).rejects.toThrow(/template/);
    await expect(readUpload("x.xls", "", Buffer.from("x"))).rejects.toThrow(/xlsx/);
  });

  it("reads Excel workbooks", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Rates");
    ws.addRow(["Origin", "Destination", "Mode", "Equipment", "Rate", "Valid to"]);
    ws.addRow(["Delhi (DEL)", "Frankfurt (FRA)", "AIR", "General cargo", 3.25, new Date(Date.UTC(2026, 2, 31))]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsed = await parseUpload(await readUpload("air.xlsx", "", buf), { currency: "EUR", mode: null, carrierName: "Lufthansa" });
    expect(parsed.rows[0]).toMatchObject({ errors: [], carrierName: "Lufthansa", rate: { mode: "AIR", basis: "PER_KG", currency: "EUR", buyAmount: 325, validTo: "2026-03-31" } });
  });
});
