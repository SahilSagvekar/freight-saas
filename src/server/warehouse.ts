import type { Tx } from "@/db";
import { Prisma } from "@/generated/prisma/client";
import type { ShipmentInput, WarehouseReceiptInput } from "@/lib/schemas";
import { ACTIVE_SHIPMENT_STATUSES, isShipmentMode, packageTotals, type ShipmentMode } from "@/lib/shipment";
import { formatReceiptNo, RECEIPT_STATUS_LABELS, receiptPackagesOf, type ReceiptStatus } from "@/lib/warehouse";
import { audit, nextNumber } from "./shared";
import { createShipment } from "./shipments";

type Ctx = { tenantId: string; actorId: string | null };
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const blank = (v: string | null | undefined) => (v && v.trim() !== "" ? v.trim() : null);

function receiptData(input: WarehouseReceiptInput) {
  const c = input.consignee;
  const consignee = c && (blank(c.name) || blank(c.address) || blank(c.phone)) ? { name: c.name?.trim() ?? "", address: c.address?.trim() ?? "", phone: c.phone?.trim() ?? "", email: c.email?.trim() ?? "" } : null;
  return {
    shipper: { name: input.shipper.name.trim(), address: input.shipper.address?.trim() ?? "", phone: input.shipper.phone?.trim() ?? "", email: input.shipper.email?.trim().toLowerCase() ?? "" },
    consignee: consignee ?? Prisma.DbNull,
    receivedBy: blank(input.receivedBy),
    deliveredBy: blank(input.deliveredBy),
    inboundTracking: blank(input.inboundTracking),
    location: blank(input.location),
    destination: blank(input.destination),
    notes: blank(input.notes),
    packages: input.packages.map((p) => ({
      quantity: p.quantity,
      packageType: p.packageType,
      description: p.description,
      lengthCm: p.lengthCm ?? null,
      widthCm: p.widthCm ?? null,
      heightCm: p.heightCm ?? null,
      grossWeightKg: p.grossWeightKg ?? null,
      marks: blank(p.marks),
    })) satisfies Prisma.InputJsonValue,
  };
}

export async function createReceipt(tx: Tx, ctx: Ctx, input: WarehouseReceiptInput) {
  const receiptNo = await nextNumber(tx, ctx.tenantId, "warehouse_receipt");
  const row = await tx.warehouseReceipt.create({ data: { tenantId: ctx.tenantId, receiptNo, ...receiptData(input) } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "warehouse_receipt.create", entity: "warehouse_receipt", entityId: row.id, after: { receiptNo } });
  return row;
}

/** Only cargo still on hand can be edited; once it's on a shipment, change it there. */
export async function updateReceipt(tx: Tx, ctx: Ctx, id: string, input: WarehouseReceiptInput): Promise<Result> {
  const before = await tx.warehouseReceipt.findUnique({ where: { id }, select: { status: true } });
  if (!before) return { ok: false, error: "That receipt no longer exists." };
  if (before.status !== "ON_HAND") return { ok: false, error: `This receipt is ${RECEIPT_STATUS_LABELS[before.status as ReceiptStatus]?.toLowerCase() ?? before.status}, so it can't be edited.` };
  await tx.warehouseReceipt.update({ where: { id }, data: { ...receiptData(input), updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "warehouse_receipt.update", entity: "warehouse_receipt", entityId: id });
  return { ok: true };
}

export async function listReceipts(tx: Tx, opts: { status?: string; q?: string; limit?: number } = {}) {
  const q = opts.q?.trim();
  const n = q && /^(wr-?)?0*(\d+)$/i.exec(q);
  return tx.warehouseReceipt.findMany({
    where: {
      ...(opts.status ? { status: opts.status } : {}),
      ...(q
        ? {
            OR: [
              ...(n ? [{ receiptNo: Number(n[2]) }] : []),
              { shipper: { path: ["name"], string_contains: q, mode: "insensitive" as const } },
              { inboundTracking: { contains: q, mode: "insensitive" as const } },
              { destination: { contains: q, mode: "insensitive" as const } },
              { location: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    },
    orderBy: { receivedAt: "desc" },
    take: opts.limit ?? 200,
    include: { shipment: { select: { id: true, shipmentNo: true } } },
  });
}

export async function receiptCounts(tx: Tx): Promise<Record<ReceiptStatus, number>> {
  const rows = await tx.warehouseReceipt.groupBy({ by: ["status"], _count: { _all: true } });
  const out: Record<ReceiptStatus, number> = { ON_HAND: 0, ASSIGNED: 0, RELEASED: 0, VOID: 0 };
  for (const r of rows) if (r.status in out) out[r.status as ReceiptStatus] = r._count._all;
  return out;
}

/** On hand → released (handed back or delivered locally) or void (entered by mistake). Either can be reopened. */
const NEXT: Record<ReceiptStatus, readonly ReceiptStatus[]> = { ON_HAND: ["RELEASED", "VOID"], ASSIGNED: [], RELEASED: ["ON_HAND"], VOID: ["ON_HAND"] };
export const nextReceiptStatuses = (from: string): readonly ReceiptStatus[] => NEXT[from as ReceiptStatus] ?? [];

export async function setReceiptStatus(tx: Tx, ctx: Ctx, id: string, to: string): Promise<Result> {
  const row = await tx.warehouseReceipt.findUnique({ where: { id }, select: { status: true } });
  if (!row) return { ok: false, error: "That receipt no longer exists." };
  if (!nextReceiptStatuses(row.status).includes(to as ReceiptStatus)) {
    return { ok: false, error: row.status === "ASSIGNED" ? "Take it off the shipment first." : `A ${RECEIPT_STATUS_LABELS[row.status as ReceiptStatus]?.toLowerCase()} receipt can't be marked ${RECEIPT_STATUS_LABELS[to as ReceiptStatus]?.toLowerCase() ?? to}.` };
  }
  await tx.warehouseReceipt.update({ where: { id }, data: { status: to, updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "warehouse_receipt.status", entity: "warehouse_receipt", entityId: id, before: { status: row.status }, after: { status: to } });
  return { ok: true };
}

/** Copies each receipt's lines onto the shipment, after the lines already there, tagged with the receipt. */
async function copyLines(tx: Tx, tenantId: string, shipmentId: string, receipts: { id: string; receiptNo: number; packages: unknown }[]) {
  const last = await tx.shipmentPackage.aggregate({ where: { shipmentId }, _max: { sortOrder: true } });
  let order = (last._max.sortOrder ?? -1) + 1;
  const rows = receipts.flatMap((r) =>
    receiptPackagesOf(r.packages).map((p) => ({
      tenantId,
      shipmentId,
      sortOrder: order++,
      quantity: p.quantity,
      packageType: p.packageType,
      description: p.description,
      lengthCm: p.lengthCm ?? null,
      widthCm: p.widthCm ?? null,
      heightCm: p.heightCm ?? null,
      grossWeightKg: p.grossWeightKg ?? null,
      // The receipt number goes in the marks unless the line already has its own, so pieces can be matched to the paperwork.
      marks: p.marks || formatReceiptNo(r.receiptNo),
      warehouseReceiptId: r.id,
    })),
  );
  if (rows.length) await tx.shipmentPackage.createMany({ data: rows });
}

/** Consolidation: puts on-hand receipts onto a shipment that is still open. All or nothing. */
export async function assignReceipts(tx: Tx, ctx: Ctx, shipmentId: string, receiptIds: string[]): Promise<Result<{ added: number }>> {
  const ids = [...new Set(receiptIds)];
  if (!ids.length) return { ok: false, error: "Choose at least one receipt." };
  const shipment = await tx.shipment.findUnique({ where: { id: shipmentId }, select: { status: true } });
  if (!shipment) return { ok: false, error: "That shipment no longer exists." };
  if (!(ACTIVE_SHIPMENT_STATUSES as readonly string[]).includes(shipment.status)) return { ok: false, error: "Receipts can only be added to a shipment that is still open." };
  // Lock the receipts so two people can't put the same cargo on two shipments at once.
  const locked = await tx.$queryRaw<{ id: string }[]>`select id from warehouse_receipts where id = any(${ids}::uuid[]) and status = 'ON_HAND' for update`;
  if (locked.length !== ids.length) return { ok: false, error: "Some of those receipts are no longer on hand. Refresh and try again." };
  const receipts = await tx.warehouseReceipt.findMany({ where: { id: { in: ids } }, orderBy: { receiptNo: "asc" }, select: { id: true, receiptNo: true, packages: true } });
  await copyLines(tx, ctx.tenantId, shipmentId, receipts);
  await tx.warehouseReceipt.updateMany({ where: { id: { in: ids } }, data: { status: "ASSIGNED", shipmentId, updatedAt: new Date() } });
  await tx.shipment.update({ where: { id: shipmentId }, data: { updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "shipment.receipts_added", entity: "shipment", entityId: shipmentId, after: { receipts: receipts.map((r) => formatReceiptNo(r.receiptNo)) } });
  return { ok: true, added: ids.length };
}

/** Takes a receipt off its shipment: its lines leave the shipment and the cargo is back on hand. */
export async function unassignReceipt(tx: Tx, ctx: Ctx, receiptId: string): Promise<Result> {
  const r = await tx.warehouseReceipt.findUnique({ where: { id: receiptId }, select: { status: true, shipmentId: true, receiptNo: true } });
  if (!r || r.status !== "ASSIGNED" || !r.shipmentId) return { ok: false, error: "That receipt isn't on a shipment." };
  const shipment = await tx.shipment.findUnique({ where: { id: r.shipmentId }, select: { status: true } });
  if (shipment && !(ACTIVE_SHIPMENT_STATUSES as readonly string[]).includes(shipment.status)) return { ok: false, error: "That shipment is finished, so its cargo can't be changed." };
  const remaining = await tx.shipmentPackage.count({ where: { shipmentId: r.shipmentId, NOT: { warehouseReceiptId: receiptId } } });
  if (remaining === 0) return { ok: false, error: "This is the only cargo on the shipment. Add another receipt or line first, or cancel the shipment." };
  await tx.shipmentPackage.deleteMany({ where: { shipmentId: r.shipmentId, warehouseReceiptId: receiptId } });
  await tx.warehouseReceipt.update({ where: { id: receiptId }, data: { status: "ON_HAND", shipmentId: null, updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "shipment.receipt_removed", entity: "shipment", entityId: r.shipmentId, after: { receipt: formatReceiptNo(r.receiptNo) } });
  return { ok: true };
}

/**
 * Starts a consolidated shipment from on-hand receipts: one receipt's shipper and consignee prefill the parties (edit them
 * after), the receipts' lines become the packages, and the receipts are marked as on the shipment.
 */
export async function shipmentFromReceipts(tx: Tx, ctx: Ctx, receiptIds: string[], mode: string, currency: string): Promise<Result<{ id: string }>> {
  const ids = [...new Set(receiptIds)];
  if (!ids.length) return { ok: false, error: "Choose at least one receipt." };
  if (!isShipmentMode(mode)) return { ok: false, error: "Choose air, ocean or road." };
  const locked = await tx.$queryRaw<{ id: string }[]>`select id from warehouse_receipts where id = any(${ids}::uuid[]) and status = 'ON_HAND' for update`;
  if (locked.length !== ids.length) return { ok: false, error: "Some of those receipts are no longer on hand. Refresh and try again." };
  const receipts = await tx.warehouseReceipt.findMany({ where: { id: { in: ids } }, orderBy: { receiptNo: "asc" } });
  const first = receipts[0]!;
  const sh = first.shipper as { name?: string; address?: string; phone?: string; email?: string };
  const co = (first.consignee ?? null) as { name?: string; address?: string; phone?: string } | null;
  const lines = receipts.flatMap((r) => receiptPackagesOf(r.packages));
  const goods = [...new Set(lines.map((l) => l.description).filter(Boolean))].join(", ").slice(0, 500) || "Consolidated cargo";
  const input: ShipmentInput = {
    mode: mode as ShipmentMode,
    customerRef: receipts.length === 1 ? formatReceiptNo(first.receiptNo) : "",
    shipper: { name: sh.name || "Shipper", address: sh.address || "—", phone: sh.phone ?? "", email: sh.email ?? "", taxId: "" },
    consignee: { name: co?.name || "To be confirmed", address: co?.address || first.destination || "—", phone: co?.phone ?? "", email: "", taxId: "" },
    notifyParty: null,
    origin: "",
    destination: first.destination ?? "",
    incoterm: "",
    goods,
    marks: "",
    currency,
    notes: `Consolidated from ${receipts.map((r) => formatReceiptNo(r.receiptNo)).join(", ")}.`,
    // createShipment needs at least one line; the real lines are copied below, tagged, and this placeholder removed.
    packages: [{ quantity: 1, packageType: "Other", description: "placeholder" }],
  };
  // origin is required by the form, not the database: an empty one is filled in on the edit screen that opens next.
  const created = await createShipment(tx, ctx, { ...input, origin: "To be confirmed" });
  await tx.shipmentPackage.deleteMany({ where: { shipmentId: created.id } });
  await copyLines(tx, ctx.tenantId, created.id, receipts);
  await tx.warehouseReceipt.updateMany({ where: { id: { in: ids } }, data: { status: "ASSIGNED", shipmentId: created.id, updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "shipment.receipts_added", entity: "shipment", entityId: created.id, after: { receipts: receipts.map((r) => formatReceiptNo(r.receiptNo)) } });
  return { ok: true, id: created.id };
}

export const receiptTotals = (packages: unknown) => packageTotals(receiptPackagesOf(packages));
