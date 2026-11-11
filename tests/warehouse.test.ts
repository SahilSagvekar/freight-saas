import { afterAll, describe, expect, it } from "vitest";
import { closeDb, withTenant } from "@/db";
import type { ShipmentInput, WarehouseReceiptInput } from "@/lib/schemas";
import { warehouseReceiptSchema } from "@/lib/schemas";
import { formFromShipment, toShipmentPayload } from "@/lib/shipment-form";
import { emptyReceiptForm, formFromReceipt, toReceiptPayload } from "@/lib/warehouse";
import { createShipment, getShipment, setShipmentStatus, updateShipment } from "@/server/shipments";
import { assignReceipts, createReceipt, listReceipts, receiptCounts, setReceiptStatus, shipmentFromReceipts, unassignReceipt, updateReceipt } from "@/server/warehouse";
import { makeTenant } from "./helpers";

afterAll(closeDb);

const party = (name: string) => ({ name, address: "1 Road", phone: "", email: "", taxId: "" });
const shipment = (over: Partial<ShipmentInput> = {}): ShipmentInput => ({
  mode: "OCEAN", customerRef: "", shipper: party("Acme"), consignee: party("Bolt"), notifyParty: null, origin: "Miami", destination: "Kingston", incoterm: "", carrier: "", vesselOrFlight: "", voyageNo: "",
  masterNo: "", houseNo: "", containerNo: "", sealNo: "", etd: "", eta: "", goods: "Household goods", marks: "", currency: "USD", notes: "",
  packages: [{ quantity: 1, packageType: "Pallet", description: "Own cargo", grossWeightKg: 50, marks: "", hsCode: "", declaredValue: null }], ...over,
});
const receipt = (name: string, over: Partial<WarehouseReceiptInput> = {}): WarehouseReceiptInput => ({
  shipper: { name, phone: "876-555-0100", email: "", address: "" },
  consignee: { name: `${name} family`, address: "Kingston", phone: "", email: "" },
  receivedBy: "Sam", deliveredBy: "Customer", inboundTracking: "", location: "A1", destination: "Kingston, Jamaica", notes: "",
  packages: [{ quantity: 2, packageType: "Drum", description: "Barrels of food", lengthCm: 60, widthCm: 60, heightCm: 90, grossWeightKg: 80, marks: "" }],
  ...over,
});

async function setup() {
  const t = await makeTenant("Wh");
  const ctx = { tenantId: t.tenantId, actorId: t.ownerUserId };
  const run = <T,>(fn: Parameters<typeof withTenant<T>>[1]) => withTenant(t.tenantId, fn);
  return { t, ctx, run };
}

describe("warehouse receipts", () => {
  it("numbers receipts, lists on-hand cargo and finds it by number, name or destination", async () => {
    const { ctx, run } = await setup();
    const a = await run((tx) => createReceipt(tx, ctx, receipt("Marcia Brown")));
    const b = await run((tx) => createReceipt(tx, ctx, receipt("Devon Clarke", { destination: "Georgetown, Guyana" })));
    expect(b.receiptNo).toBe(a.receiptNo + 1);
    expect(await run((tx) => receiptCounts(tx))).toMatchObject({ ON_HAND: 2 });
    expect((await run((tx) => listReceipts(tx, { q: `WR-${String(b.receiptNo).padStart(5, "0")}` }))).map((r) => r.id)).toEqual([b.id]);
    expect((await run((tx) => listReceipts(tx, { q: "marcia" }))).map((r) => r.id)).toEqual([a.id]);
    expect((await run((tx) => listReceipts(tx, { q: "guyana" }))).map((r) => r.id)).toEqual([b.id]);
  });

  it("round-trips the form, and rejects a receipt with no sender or no cargo", () => {
    const form = { ...emptyReceiptForm("Sam"), shipperName: "Ana", destination: "Lagos" };
    form.packages[0] = { ...form.packages[0]!, quantity: "3", description: "Boxes", weight: "12.5" };
    const parsed = warehouseReceiptSchema.safeParse(toReceiptPayload(form));
    expect(parsed.success).toBe(true);
    expect(parsed.data?.packages[0]).toMatchObject({ quantity: 3, grossWeightKg: 12.5 });
    expect(parsed.data?.consignee).toBeNull();
    const back = formFromReceipt({ ...parsed.data!, shipper: parsed.data!.shipper, consignee: null, receivedBy: "Sam", deliveredBy: null, inboundTracking: null, location: null, destination: "Lagos", notes: null, packages: parsed.data!.packages });
    expect(back.packages[0]).toMatchObject({ quantity: "3", weight: "12.5" });
    expect(warehouseReceiptSchema.safeParse(toReceiptPayload(emptyReceiptForm())).success).toBe(false);
    expect(warehouseReceiptSchema.safeParse({ ...toReceiptPayload(form), packages: [] }).success).toBe(false);
  });

  it("consolidates receipts onto a shipment, tagged, and the tags survive editing the shipment", async () => {
    const { ctx, run } = await setup();
    const s = await run((tx) => createShipment(tx, ctx, shipment()));
    const r1 = await run((tx) => createReceipt(tx, ctx, receipt("One")));
    const r2 = await run((tx) => createReceipt(tx, ctx, receipt("Two", { packages: [{ quantity: 1, packageType: "Carton", description: "Clothes", grossWeightKg: 20, marks: "TWO-1" }] })));
    expect(await run((tx) => assignReceipts(tx, ctx, s.id, [r1.id, r2.id]))).toMatchObject({ ok: true, added: 2 });

    const loaded = (await run((tx) => getShipment(tx, s.id)))!;
    expect(loaded.packages.map((p) => [p.description, p.warehouseReceiptId])).toEqual([["Own cargo", null], ["Barrels of food", r1.id], ["Clothes", r2.id]]);
    expect(loaded.packages[1]!.marks).toMatch(/^WR-\d{5}$/); // receipt number fills empty marks
    expect(loaded.packages[2]!.marks).toBe("TWO-1"); // its own marks are kept

    // Can't put the same cargo on a second shipment.
    const other = await run((tx) => createShipment(tx, ctx, shipment()));
    expect(await run((tx) => assignReceipts(tx, ctx, other.id, [r1.id]))).toMatchObject({ ok: false, error: expect.stringMatching(/no longer on hand/) });

    // Saving the shipment through the form keeps the links.
    const form = formFromShipment(loaded);
    const { payload } = toShipmentPayload(form, "USD");
    await run((tx) => updateShipment(tx, ctx, s.id, payload as ShipmentInput));
    const again = (await run((tx) => getShipment(tx, s.id)))!;
    expect(again.packages.filter((p) => p.warehouseReceiptId).map((p) => p.warehouseReceiptId)).toEqual([r1.id, r2.id]);

    // Deleting a receipt's lines in the form puts that receipt back on hand.
    const trimmed = { ...form, packages: form.packages.filter((p) => p.receiptId !== r2.id) };
    await run((tx) => updateShipment(tx, ctx, s.id, toShipmentPayload(trimmed, "USD").payload as ShipmentInput));
    expect(await run((tx) => tx.warehouseReceipt.findUniqueOrThrow({ where: { id: r2.id } }))).toMatchObject({ status: "ON_HAND", shipmentId: null });

    // A line can't claim a receipt that isn't on this shipment.
    const forged = { ...trimmed, packages: [...trimmed.packages, { ...trimmed.packages[0]!, key: 99, receiptId: r2.id }] };
    await run((tx) => updateShipment(tx, ctx, s.id, toShipmentPayload(forged, "USD").payload as ShipmentInput));
    expect((await run((tx) => getShipment(tx, s.id)))!.packages.filter((p) => p.warehouseReceiptId === r2.id)).toHaveLength(0);
  });

  it("takes a receipt off again, but never leaves a shipment with no cargo, and not once it's finished", async () => {
    const { ctx, run } = await setup();
    const r = await run((tx) => createReceipt(tx, ctx, receipt("Solo")));
    const made = await run((tx) => shipmentFromReceipts(tx, ctx, [r.id], "OCEAN", "USD"));
    expect(made.ok).toBe(true);
    const id = made.ok ? made.id : "";
    const s = (await run((tx) => getShipment(tx, id)))!;
    expect(s.packages.map((p) => p.description)).toEqual(["Barrels of food"]); // the placeholder is gone
    expect(s.consignee).toMatchObject({ name: "Solo family" });
    expect(s.destination).toBe("Kingston, Jamaica");
    expect(await run((tx) => unassignReceipt(tx, ctx, r.id))).toMatchObject({ ok: false, error: expect.stringMatching(/only cargo/) });

    const r2 = await run((tx) => createReceipt(tx, ctx, receipt("Second")));
    await run((tx) => assignReceipts(tx, ctx, id, [r2.id]));
    expect(await run((tx) => unassignReceipt(tx, ctx, r2.id))).toMatchObject({ ok: true });
    expect((await run((tx) => getShipment(tx, id)))!.packages.some((p) => p.warehouseReceiptId === r2.id)).toBe(false);
    expect(await run((tx) => tx.warehouseReceipt.findUniqueOrThrow({ where: { id: r2.id } }))).toMatchObject({ status: "ON_HAND" });

    await run((tx) => assignReceipts(tx, ctx, id, [r2.id]));
    await run((tx) => setShipmentStatus(tx, ctx, id, "CANCELLED", {}));
    expect(await run((tx) => unassignReceipt(tx, ctx, r2.id))).toMatchObject({ ok: false, error: expect.stringMatching(/finished/) });
    const r3 = await run((tx) => createReceipt(tx, ctx, receipt("Third")));
    expect(await run((tx) => assignReceipts(tx, ctx, id, [r3.id]))).toMatchObject({ ok: false, error: expect.stringMatching(/still open/) });
  });

  it("only edits cargo still on hand, and moves between released, void and on hand", async () => {
    const { ctx, run } = await setup();
    const r = await run((tx) => createReceipt(tx, ctx, receipt("Edit")));
    expect(await run((tx) => updateReceipt(tx, ctx, r.id, receipt("Edited")))).toMatchObject({ ok: true });
    expect(await run((tx) => setReceiptStatus(tx, ctx, r.id, "RELEASED"))).toMatchObject({ ok: true });
    expect(await run((tx) => updateReceipt(tx, ctx, r.id, receipt("Again")))).toMatchObject({ ok: false, error: expect.stringMatching(/released/) });
    expect(await run((tx) => setReceiptStatus(tx, ctx, r.id, "VOID"))).toMatchObject({ ok: false });
    expect(await run((tx) => setReceiptStatus(tx, ctx, r.id, "ON_HAND"))).toMatchObject({ ok: true });
    expect(await run((tx) => setReceiptStatus(tx, ctx, r.id, "ASSIGNED"))).toMatchObject({ ok: false });
  });

  it("keeps each company's warehouse to itself", async () => {
    const a = await setup();
    const b = await setup();
    const r = await a.run((tx) => createReceipt(tx, a.ctx, receipt("Private")));
    expect(await b.run((tx) => tx.warehouseReceipt.findUnique({ where: { id: r.id } }))).toBeNull();
    const sb = await b.run((tx) => createShipment(tx, b.ctx, shipment()));
    expect(await b.run((tx) => assignReceipts(tx, b.ctx, sb.id, [r.id]))).toMatchObject({ ok: false });
    expect(await b.run((tx) => shipmentFromReceipts(tx, b.ctx, [r.id], "AIR", "USD"))).toMatchObject({ ok: false });
    expect(await a.run((tx) => tx.warehouseReceipt.findUniqueOrThrow({ where: { id: r.id } }))).toMatchObject({ status: "ON_HAND" });
  });
});
