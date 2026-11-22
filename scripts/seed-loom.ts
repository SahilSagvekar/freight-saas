/**
 * Fills a workspace with realistic demo data for screen recordings: inquiries, quotes, shipments at every stage,
 * warehouse receipts with a consolidation, and paid / unpaid / overdue invoices. Everything goes through the app's
 * own functions, so numbers, totals, history and tracking all line up.
 *
 * New demo workspace (recommended; it never touches a customer's data):
 *   ADMIN_DATABASE_URL='…' npx tsx scripts/seed-loom.ts --new --email demo@yourdomain.com --password 'choose-one'
 *
 * Add to a workspace you already own (refuses if it already has real-looking data, unless --force):
 *   ADMIN_DATABASE_URL='…' npx tsx scripts/seed-loom.ts --email you@yourdomain.com
 *
 * The new workspace is "comped" (no trial, no billing) and does not use a founding-offer spot.
 */
import { parseArgs } from "node:util";
import { adminDb, closeDb, withTenant, type Tx } from "@/db";
import type { ShipmentInput, WarehouseReceiptInput } from "@/lib/schemas";
import { provisionTenant } from "@/server/provision";
import { createInquiry, setInquiryStatus } from "@/server/inquiries";
import { createQuote, setQuoteStatus } from "@/server/quotes";
import { createShipment, setShipmentStatus } from "@/server/shipments";
import { createFreightInvoice, setFreightInvoiceStatus } from "@/server/freight-invoices";
import { setTenantSetting } from "@/server/shared";

const { values: args } = parseArgs({ options: { new: { type: "boolean" }, email: { type: "string" }, password: { type: "string" }, name: { type: "string" }, force: { type: "boolean" } } });
if (!args.email) throw new Error("Pass --email (the owner's email). Add --new to create a fresh demo workspace.");

const DAY = 86_400_000;
const ago = (days: number, hours = 0) => new Date(Date.now() - days * DAY - hours * 3_600_000);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const inDays = (n: number) => ymd(new Date(Date.now() + n * DAY));
const party = (name: string, address: string, phone = "", email = "") => ({ name, address, phone, email, taxId: "" });
type Pkg = ShipmentInput["packages"][number];
const pkg = (quantity: number, packageType: string, description: string, kg: number, dims: [number, number, number] | null, hsCode = "", value: number | null = null, marks = ""): Pkg => ({
  quantity, packageType, description, grossWeightKg: kg, lengthCm: dims?.[0] ?? null, widthCm: dims?.[1] ?? null, heightCm: dims?.[2] ?? null, marks, hsCode, declaredValue: value,
});

async function workspace() {
  const email = args.email!.trim().toLowerCase();
  if (args.new) {
    if (!args.password || args.password.length < 10) throw new Error("With --new, pass --password (10+ characters) for the demo owner.");
    const t = await provisionTenant({ name: args.name ?? "Coastline Freight", baseCurrency: "USD", locale: "en-US", timeZone: "America/New_York", owner: { name: "Maria Lopez", email, password: args.password }, workspaceKind: "freight" });
    return { tenantId: t.tenantId, userId: t.ownerUserId, created: true };
  }
  const m = await adminDb().membership.findFirst({ where: { user: { email }, status: "active" }, include: { tenant: true }, orderBy: { createdAt: "asc" } });
  if (!m) throw new Error(`No active workspace for ${email}.`);
  if (m.tenant.workspaceKind !== "freight") throw new Error(`"${m.tenant.name}" is not a freight workspace.`);
  const existing = await adminDb().shipment.count({ where: { tenantId: m.tenantId } });
  if (existing > 3 && !args.force) throw new Error(`"${m.tenant.name}" already has ${existing} shipments. Use --new for a separate demo workspace, or --force to add anyway.`);
  return { tenantId: m.tenantId, userId: m.userId, created: false };
}

async function backdate(tx: Tx, table: "inquiry" | "quote" | "shipment" | "warehouseReceipt", id: string, when: Date) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (tx[table] as any).update({ where: { id }, data: { createdAt: when, ...(table === "warehouseReceipt" ? { receivedAt: when } : {}) } });
}

/** Moves a shipment through statuses, spacing the history entries out in the past. */
async function advance(tx: Tx, ctx: { tenantId: string; actorId: string }, id: string, start: Date, steps: [string, string, string?][]) {
  await tx.shipmentEvent.updateMany({ where: { shipmentId: id }, data: { createdAt: start } });
  let when = start.getTime();
  for (const [status, location, note] of steps) {
    const r = await setShipmentStatus(tx, ctx, id, status, { location, note });
    if (!r.ok) throw new Error(`status ${status}: ${r.error}`);
    when += (1 + Math.random()) * DAY * 0.8;
    const last = await tx.shipmentEvent.findFirst({ where: { shipmentId: id }, orderBy: { createdAt: "desc" } });
    if (last) await tx.shipmentEvent.update({ where: { id: last.id }, data: { createdAt: new Date(Math.min(when, Date.now() - 3_600_000)) } });
  }
}

async function main() {
  const w = await workspace();
  const ctx = { tenantId: w.tenantId, actorId: w.userId };
  const form = { tenantId: w.tenantId, actorId: null, source: "FORM" as const };

  const summary = await withTenant(w.tenantId, async (tx) => {
    // Company details, printed on every document.
    const settings: [string, unknown][] = [
      ["docCompanyAddress", "8200 NW 27th Street, Suite 104\nDoral, FL 33122, USA"],
      ["docCompanyPhone", "+1 305 555 0142"],
      ["docCompanyEmail", "ops@coastlinefreight.com"],
      ["docCompanyTaxId", "FMC OTI 028114N"],
      ["inquiryEnabled", true],
      ["docTerms", "Received in apparent good order and condition unless otherwise noted. Carriage is subject to the terms and conditions of the carrier's bill of lading, available on request."],
      ["invoiceNote", "Pay by ACH or wire to Coastline Freight LLC · Bank of Miami · Routing 066000000 · Account ending 4417"],
    ];
    for (const [k, v] of settings) {
      const has = await tx.tenantSetting.findUnique({ where: { tenantId_key: { tenantId: w.tenantId, key: k } } });
      if (!has || w.created) await setTenantSetting(tx, w.tenantId, k, v);
    }

    // ---- Inquiries from the website form ----
    const inq = async (days: number, i: { name: string; company?: string; email: string; phone?: string; mode: string; origin: string; destination: string; cargo: string; weightKg?: number; message?: string }, status?: "QUOTED" | "WON" | "LOST") => {
      const row = await createInquiry(tx, form, { phone: "", company: "", message: "", ...i } as never);
      if (status) await setInquiryStatus(tx, ctx, row.id, status);
      await backdate(tx, "inquiry", row.id, ago(days, 3 + Math.random() * 6));
      return row;
    };
    const iWilliams = await inq(12, { name: "Andre Williams", company: "Williams Hardware", email: "andre@williamshardware.com", phone: "+1 305 555 0187", mode: "OCEAN", origin: "Miami, FL", destination: "Kingston, Jamaica", cargo: "4 pallets of building supplies (tiles and plumbing)", weightKg: 1800 }, "WON");
    const iIsland = await inq(15, { name: "Marcus Brown", company: "Island Grocers", email: "marcus@islandgrocers.bs", mode: "OCEAN", origin: "Fort Lauderdale, FL", destination: "Nassau, Bahamas", cargo: "10 pallets of dry groceries", weightKg: 6200 }, "WON");
    const iOkafor = await inq(4, { name: "Grace Okafor", company: "Okafor Imports", email: "grace@okaforimports.com", mode: "AIR", origin: "Houston, TX", destination: "Lagos, Nigeria", cargo: "Medical supplies, 12 cartons", weightKg: 240, message: "Need it there before the 28th if possible." }, "QUOTED");
    const iReyes = await inq(3, { name: "Daniel Reyes", company: "Reyes Auto Parts", email: "daniel@reyesautoparts.com", mode: "GROUND", origin: "Laredo, TX", destination: "Monterrey, Mexico", cargo: "2 pallets of brake components", weightKg: 900 }, "QUOTED");
    const iNair = await inq(2, { name: "Priya Nair", company: "Nair Textiles", email: "priya@nairtextiles.ca", mode: "OCEAN", origin: "Toronto, ON", destination: "Port of Spain, Trinidad", cargo: "One 20ft container of fabric rolls", weightKg: 9500 }, "QUOTED");
    await inq(9, { name: "Kevin O'Brien", company: "Northline Tools", email: "kevin@northlinetools.com", mode: "OCEAN", origin: "Los Angeles, CA", destination: "Honolulu, HI", cargo: "6 crates of power tools", weightKg: 1400 }, "LOST");
    await inq(1, { name: "Luis Martinez", email: "luis.martinez@gmail.com", phone: "+1 786 555 0133", mode: "OCEAN", origin: "Miami, FL", destination: "Santo Domingo, DR", cargo: "Household goods, 6 barrels", weightKg: 420 });
    await inq(0, { name: "Sophie Tremblay", company: "Maison Tremblay", email: "sophie@maisontremblay.ca", mode: "AIR", origin: "Montréal, QC", destination: "Port-au-Prince, Haiti", cargo: "8 cartons of cosmetics", weightKg: 160 });

    // ---- Quotes ----
    const q = async (days: number, input: Parameters<typeof createQuote>[2], status?: "SENT" | "REJECTED") => {
      const row = await createQuote(tx, ctx, input);
      if (status) await setQuoteStatus(tx, ctx, row.id, status);
      await backdate(tx, "quote", row.id, ago(days, 2));
      return row;
    };
    const base = { currency: "USD", notes: "", customerAddress: "" };
    const qWilliams = await q(11, { ...base, customerName: "Andre Williams", customerCompany: "Williams Hardware", customerEmail: "andre@williamshardware.com", customerAddress: "2150 NW 79th Avenue\nMiami, FL 33122", mode: "OCEAN", origin: "Miami, FL", destination: "Kingston, Jamaica", validUntil: inDays(3), taxBp: 0, inquiryId: iWilliams.id, notes: "Door to port. Destination customs quoted separately.",
      lines: [{ description: "Ocean freight LCL, Miami → Kingston (5.3 m³)", quantity: 1, unitPrice: 98000 }, { description: "Pickup in Miami", quantity: 1, unitPrice: 18500 }, { description: "Documentation fee", quantity: 1, unitPrice: 6500 }] }, "SENT");
    const qIsland = await q(14, { ...base, customerName: "Marcus Brown", customerCompany: "Island Grocers", customerEmail: "marcus@islandgrocers.bs", mode: "OCEAN", origin: "Fort Lauderdale, FL", destination: "Nassau, Bahamas", validUntil: inDays(1), taxBp: 0, inquiryId: iIsland.id,
      lines: [{ description: "Ocean freight, 10 pallets, Port Everglades → Nassau", quantity: 10, unitPrice: 14500 }, { description: "Terminal handling", quantity: 1, unitPrice: 22000 }, { description: "Documentation fee", quantity: 1, unitPrice: 6500 }] }, "SENT");
    await q(3, { ...base, customerName: "Grace Okafor", customerCompany: "Okafor Imports", customerEmail: "grace@okaforimports.com", mode: "AIR", origin: "Houston, TX", destination: "Lagos, Nigeria", validUntil: inDays(10), taxBp: 0, inquiryId: iOkafor.id,
      lines: [{ description: "Air freight IAH → LOS, chargeable 260 kg", quantity: 260, unitPrice: 485 }, { description: "Screening and security fee", quantity: 1, unitPrice: 9500 }, { description: "Airway bill fee", quantity: 1, unitPrice: 4500 }] }, "SENT");
    await q(2, { ...base, customerName: "Daniel Reyes", customerCompany: "Reyes Auto Parts", customerEmail: "daniel@reyesautoparts.com", mode: "GROUND", origin: "Laredo, TX", destination: "Monterrey, Mexico", validUntil: inDays(12), taxBp: 0, inquiryId: iReyes.id,
      lines: [{ description: "Cross-border LTL, Laredo → Monterrey", quantity: 1, unitPrice: 68000 }, { description: "Customs broker coordination", quantity: 1, unitPrice: 15000 }] }, "SENT");
    await q(1, { ...base, customerName: "Priya Nair", customerCompany: "Nair Textiles", customerEmail: "priya@nairtextiles.ca", mode: "OCEAN", origin: "Toronto, ON", destination: "Port of Spain, Trinidad", validUntil: inDays(14), taxBp: 1300, inquiryId: iNair.id,
      lines: [{ description: "Ocean freight FCL 20ft, Halifax → Port of Spain", quantity: 1, unitPrice: 285000 }, { description: "Rail and drayage, Toronto → Halifax", quantity: 1, unitPrice: 112000 }, { description: "Documentation fee", quantity: 1, unitPrice: 7500 }] });

    // ---- Shipments ----
    const ship = async (days: number, input: Omit<ShipmentInput, "currency" | "notes" | "marks" | "notifyParty" | "customerRef" | "incoterm"> & Partial<ShipmentInput>, links: { quoteId?: string; inquiryId?: string } = {}) => {
      const row = await createShipment(tx, ctx, { currency: "USD", notes: "", marks: "", notifyParty: null, customerRef: "", incoterm: "", ...input } as ShipmentInput, links);
      await backdate(tx, "shipment", row.id, ago(days, 4));
      if (links.quoteId) await tx.quote.update({ where: { id: links.quoteId }, data: { shipmentId: row.id, status: "ACCEPTED" } });
      return row;
    };
    const blank = { masterNo: "", houseNo: "", containerNo: "", sealNo: "", vesselOrFlight: "", voyageNo: "", carrier: "", etd: "", eta: "" };

    const sWilliams = await ship(10, { ...blank, mode: "OCEAN", customerRef: "WH-2214", incoterm: "CIF",
      shipper: party("Williams Hardware", "2150 NW 79th Avenue\nMiami, FL 33122", "+1 305 555 0187", "andre@williamshardware.com"),
      consignee: party("Williams Hardware Jamaica", "14 Port Royal Street\nKingston, Jamaica", "+1 876 555 0110", "kingston@williamshardware.com"),
      origin: "Miami, FL", destination: "Kingston, Jamaica", carrier: "Seaboard Marine", vesselOrFlight: "Seaboard Blue", voyageNo: "SB-112", masterNo: "SMLU7781204", houseNo: "CLF-26-0118", containerNo: "SMLU 482910-3", sealNo: "SB 0098812", etd: inDays(-3), eta: inDays(2),
      goods: "Building supplies: ceramic floor tiles and plumbing fittings",
      packages: [pkg(3, "Pallet", "Ceramic floor tiles", 1350, [120, 100, 110], "6907.21", 420000, "WH-2214"), pkg(1, "Pallet", "Plumbing fittings", 450, [120, 100, 110], "7412.20", 180000, "WH-2214")] },
      { quoteId: qWilliams.id, inquiryId: iWilliams.id });
    await advance(tx, ctx, sWilliams.id, ago(9), [["PICKED_UP", "Doral warehouse"], ["IN_TRANSIT", "Port Everglades", "Loaded on Seaboard Blue"]]);

    const sIsland = await ship(13, { ...blank, mode: "OCEAN", customerRef: "IG-0981", incoterm: "CFR",
      shipper: party("Island Grocers (US buying office)", "1500 SE 17th Street\nFort Lauderdale, FL 33316", "+1 954 555 0120"),
      consignee: party("Island Grocers Ltd", "East Bay Street\nNassau, Bahamas", "+1 242 555 0199", "receiving@islandgrocers.bs"),
      origin: "Port Everglades, FL", destination: "Nassau, Bahamas", carrier: "Tropical Shipping", vesselOrFlight: "Tropic Lissette", voyageNo: "TL-2246", masterNo: "TSCW8822041", houseNo: "CLF-26-0112", containerNo: "TTNU 902118-7", sealNo: "TS 4471029", etd: inDays(-6), eta: inDays(-4),
      goods: "Dry groceries: rice, canned goods, cooking oil",
      packages: [pkg(6, "Pallet", "Rice and canned goods", 3900, [120, 100, 140], "1006.30", 640000, "IG-0981"), pkg(4, "Pallet", "Cooking oil", 2300, [120, 100, 120], "1512.19", 410000, "IG-0981")] },
      { quoteId: qIsland.id, inquiryId: iIsland.id });
    await advance(tx, ctx, sIsland.id, ago(12), [["PICKED_UP", "Fort Lauderdale"], ["IN_TRANSIT", "Port Everglades"], ["ARRIVED", "Nassau Container Port"]]);

    const sPharma = await ship(20, { ...blank, mode: "AIR", customerRef: "BW-5531",
      shipper: party("Bluewater Pharma", "7400 NW 19th Street\nMiami, FL 33126", "+1 305 555 0166"),
      consignee: party("Bluewater Pharma Trinidad", "Churchill Roosevelt Highway\nPort of Spain, Trinidad", "+1 868 555 0140"),
      origin: "Miami (MIA)", destination: "Port of Spain (POS)", carrier: "Caribbean Airlines Cargo", vesselOrFlight: "BW 485", masterNo: "106-44829310", houseNo: "CLF-A-0207", etd: inDays(-17), eta: inDays(-16),
      goods: "Pharmaceuticals, temperature controlled",
      packages: [pkg(6, "Carton", "Vitamin supplements", 96, [60, 40, 40], "2936.27", 860000, "BW-5531")] });
    await advance(tx, ctx, sPharma.id, ago(19), [["PICKED_UP", "Miami"], ["IN_TRANSIT", "MIA"], ["ARRIVED", "Piarco Airport"], ["CLEARED", "Port of Spain"], ["DELIVERED", "Port of Spain", "Signed by R. Ali"]]);

    const sMachinery = await ship(5, { ...blank, mode: "GROUND", customerRef: "GCM-118",
      shipper: party("Gulf Coast Machinery", "9100 Clinton Drive\nHouston, TX 77029", "+1 713 555 0175"),
      consignee: party("Industrias del Norte", "Av. Constitución 1200\nMonterrey, NL, Mexico", "+52 81 5555 0101"),
      origin: "Houston, TX", destination: "Monterrey, Mexico", carrier: "Lone Star Cross-Border", vesselOrFlight: "Truck 47", etd: inDays(-1), eta: inDays(2),
      goods: "Industrial air compressor",
      packages: [pkg(1, "Crate", "Industrial air compressor", 1250, [220, 120, 160], "8414.80", 2450000, "GCM-118")] });
    await advance(tx, ctx, sMachinery.id, ago(2), [["PICKED_UP", "Houston, TX"]]);

    const sMaple = await ship(16, { ...blank, mode: "OCEAN", customerRef: "MLE-3307", incoterm: "FOB",
      shipper: party("Maple Leaf Exports", "250 Ferrier Street\nMarkham, ON L3R 2Z5, Canada", "+1 905 555 0150"),
      consignee: party("Bridgetown Trading Co.", "Bay Street\nBridgetown, Barbados", "+1 246 555 0107"),
      origin: "Halifax, NS", destination: "Bridgetown, Barbados", carrier: "Crowley", vesselOrFlight: "Crowley Caribe", voyageNo: "CC-31", masterNo: "CMCU2210984", houseNo: "CLF-26-0109", containerNo: "CMCU 330814-2", sealNo: "CR 8820013", etd: inDays(-13), eta: inDays(-2),
      goods: "Maple syrup and packaged foods",
      packages: [pkg(8, "Pallet", "Maple syrup, glass bottles", 5200, [120, 100, 120], "1702.20", 1280000, "MLE-3307")] });
    await advance(tx, ctx, sMaple.id, ago(15), [["PICKED_UP", "Markham, ON"], ["IN_TRANSIT", "Halifax"], ["ARRIVED", "Bridgetown Port"], ["CLEARED", "Bridgetown"]]);

    // ---- Warehouse: receipts, three of them consolidated (skipped if the warehouse feature isn't deployed yet) ----
    let warehouse = "skipped (the warehouse migration isn't applied to this database yet)";
    // Check first: a failed query would abort the whole transaction, so never "try it and see".
    const [{ exists }] = await tx.$queryRaw<{ exists: boolean }[]>`select to_regclass('public.warehouse_receipts') is not null as exists`;
    if (exists) {
      const wh = await import("@/server/warehouse");
      const rec = async (days: number, input: WarehouseReceiptInput) => {
        const r = await wh.createReceipt(tx, ctx, input);
        await backdate(tx, "warehouseReceipt", r.id, ago(days, 5));
        return r;
      };
      const rx = (name: string, phone: string, dest: string, lines: WarehouseReceiptInput["packages"], extra: Partial<WarehouseReceiptInput> = {}): WarehouseReceiptInput => ({
        shipper: { name, phone, email: "", address: "" }, consignee: null, receivedBy: "Maria Lopez", deliveredBy: "Customer", inboundTracking: "", location: "Bay A", destination: dest, notes: "", packages: lines, ...extra,
      });
      const r1 = await rec(6, rx("Marcia Brown", "+1 718 555 0144", "Kingston, Jamaica", [{ quantity: 2, packageType: "Drum", description: "Barrels of food and clothing", grossWeightKg: 160, lengthCm: 60, widthCm: 60, heightCm: 90, marks: "" }]));
      const r2 = await rec(5, rx("Devon Clarke", "+1 305 555 0161", "Kingston, Jamaica", [{ quantity: 3, packageType: "Carton", description: "Household goods", grossWeightKg: 75, lengthCm: 60, widthCm: 50, heightCm: 50, marks: "" }], { deliveredBy: "UPS", inboundTracking: "1Z84X3W20391827710" }));
      const r3 = await rec(4, rx("Paulette Henry", "+1 954 555 0129", "Kingston, Jamaica", [{ quantity: 1, packageType: "Crate", description: "Washing machine", grossWeightKg: 70, lengthCm: 70, widthCm: 65, heightCm: 95, marks: "" }]));
      await rec(2, rx("Sandra Thompson", "+1 786 555 0172", "Montego Bay, Jamaica", [{ quantity: 5, packageType: "Carton", description: "School supplies", grossWeightKg: 60, lengthCm: 50, widthCm: 40, heightCm: 40, marks: "" }], { location: "Bay B" }));
      await rec(1, rx("Kemar Reid", "+1 347 555 0191", "Georgetown, Guyana", [{ quantity: 1, packageType: "Crate", description: "Motorcycle parts", grossWeightKg: 95, lengthCm: 100, widthCm: 60, heightCm: 60, marks: "" }], { location: "Bay B", deliveredBy: "FedEx Freight" }));
      const made = await wh.shipmentFromReceipts(tx, ctx, [r1.id, r2.id, r3.id], "OCEAN", "USD");
      if (made.ok) {
        await tx.shipment.update({ where: { id: made.id }, data: {
          origin: "Port Everglades, FL", destination: "Kingston, Jamaica", shipper: party("Coastline Freight", "8200 NW 27th Street\nDoral, FL 33122", "+1 305 555 0142"),
          consignee: party("Island Link Logistics", "Newport West\nKingston, Jamaica", "+1 876 555 0177"), carrier: "Seaboard Marine", vesselOrFlight: "Seaboard Blue", voyageNo: "SB-114", etd: new Date(inDays(4)), eta: new Date(inDays(8)), goods: "Consolidated personal effects and household goods" } });
        await backdate(tx, "shipment", made.id, ago(1, 2));
      }
      warehouse = "5 receipts, 3 consolidated onto a shipment";
    }

    // ---- Invoices: paid, unpaid, overdue ----
    const inv = async (input: Parameters<typeof createFreightInvoice>[2], paid?: boolean) => {
      const row = await createFreightInvoice(tx, ctx, input);
      if (paid) await setFreightInvoiceStatus(tx, ctx, row.id, "PAID", input.dueOn < ymd(new Date()) ? input.dueOn : ymd(new Date()));
      return row;
    };
    const cust = (name: string, company: string, email: string, address: string) => ({ customerName: name, customerCompany: company, customerEmail: email, customerAddress: address, currency: "USD", taxBp: 0, notes: "" });
    await inv({ ...cust("Andre Williams", "Williams Hardware", "andre@williamshardware.com", "2150 NW 79th Avenue\nMiami, FL 33122"), reference: "WH-2214", issuedOn: inDays(-3), dueOn: inDays(11), shipmentId: sWilliams.id, quoteId: qWilliams.id,
      lines: [{ description: "Ocean freight LCL, Miami → Kingston (5.3 m³)", quantity: 1, unitPrice: 98000 }, { description: "Pickup in Miami", quantity: 1, unitPrice: 18500 }, { description: "Documentation fee", quantity: 1, unitPrice: 6500 }] });
    await inv({ ...cust("Marcus Brown", "Island Grocers", "marcus@islandgrocers.bs", "East Bay Street\nNassau, Bahamas"), reference: "IG-0981", issuedOn: inDays(-19), dueOn: inDays(-5), shipmentId: sIsland.id, quoteId: qIsland.id,
      lines: [{ description: "Ocean freight, 10 pallets, Port Everglades → Nassau", quantity: 10, unitPrice: 14500 }, { description: "Terminal handling", quantity: 1, unitPrice: 22000 }, { description: "Documentation fee", quantity: 1, unitPrice: 6500 }] });
    await inv({ ...cust("Rhea Ali", "Bluewater Pharma", "accounts@bluewaterpharma.com", "7400 NW 19th Street\nMiami, FL 33126"), reference: "BW-5531", issuedOn: inDays(-16), dueOn: inDays(-2), shipmentId: sPharma.id,
      lines: [{ description: "Air freight MIA → POS, chargeable 120 kg", quantity: 120, unitPrice: 395 }, { description: "Temperature-controlled handling", quantity: 1, unitPrice: 12500 }, { description: "Airway bill fee", quantity: 1, unitPrice: 4500 }] }, true);
    await inv({ ...cust("Tom Gallant", "Maple Leaf Exports", "tom@mapleleafexports.ca", "250 Ferrier Street\nMarkham, ON L3R 2Z5"), reference: "MLE-3307", issuedOn: inDays(-2), dueOn: inDays(28), shipmentId: sMaple.id,
      lines: [{ description: "Ocean freight FCL 20ft, Halifax → Bridgetown", quantity: 1, unitPrice: 265000 }, { description: "Drayage, Markham → Halifax", quantity: 1, unitPrice: 98000 }, { description: "Documentation fee", quantity: 1, unitPrice: 7500 }] });
    await inv({ ...cust("Luis Fernández", "Gulf Coast Machinery", "ap@gulfcoastmachinery.com", "9100 Clinton Drive\nHouston, TX 77029"), reference: "GCM-118", issuedOn: inDays(-1), dueOn: inDays(14), shipmentId: sMachinery.id,
      lines: [{ description: "Cross-border FTL, Houston → Monterrey", quantity: 1, unitPrice: 245000 }, { description: "Customs broker coordination", quantity: 1, unitPrice: 15000 }] }, true);

    return warehouse;
  });

  const t = await adminDb().tenant.findUniqueOrThrow({ where: { id: w.tenantId }, select: { name: true, slug: true } });
  console.log(`\nDone: "${t.name}"`);
  console.log("  8 inquiries (2 new), 5 quotes, 5 shipments at different stages, invoices paid / unpaid / overdue");
  console.log(`  Warehouse: ${summary}`);
  if (w.created) console.log(`  Sign in with ${args.email} and the password you chose. Website form: /inquire/${t.slug}`);
  await closeDb();
}

main().catch(async (e) => {
  console.error(e instanceof Error ? e.message : e);
  await closeDb().catch(() => {});
  process.exit(1);
});