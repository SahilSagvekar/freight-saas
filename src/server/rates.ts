import type { Tx } from "@/db";
import type { Prisma } from "@/generated/prisma/client";
import { placeMatches, quoteLinesFromRate, rateCost, sellTotal, validOn, type RateSource } from "@/lib/rates";
import type { CarrierInput, RateInput } from "@/lib/schemas";
import { parseDay, type ShipmentMode } from "@/lib/shipment";
import { audit } from "./shared";

type Ctx = { tenantId: string; actorId: string | null };
const blank = (v: string | null | undefined) => (v && v.trim() !== "" ? v.trim() : null);

export async function saveCarrier(tx: Tx, ctx: Ctx, id: string | null, input: CarrierInput) {
  const data = {
    name: input.name,
    kind: input.kind,
    mode: input.mode ? input.mode : null,
    code: blank(input.code)?.toUpperCase() ?? null,
    email: blank(input.email)?.toLowerCase() ?? null,
    contactName: blank(input.contactName),
    phone: blank(input.phone),
    notes: blank(input.notes),
  };
  const row = id ? await tx.carrier.update({ where: { id }, data: { ...data, updatedAt: new Date() } }) : await tx.carrier.create({ data: { tenantId: ctx.tenantId, ...data } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: id ? "carrier.update" : "carrier.create", entity: "carrier", entityId: row.id, after: { name: row.name } });
  return row;
}

export async function setCarrierActive(tx: Tx, ctx: Ctx, id: string, active: boolean) {
  const res = await tx.carrier.updateMany({ where: { id }, data: { active, updatedAt: new Date() } });
  if (res.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: active ? "carrier.activate" : "carrier.deactivate", entity: "carrier", entityId: id });
  return res.count > 0;
}

export const listCarriers = (tx: Tx, opts: { activeOnly?: boolean } = {}) =>
  tx.carrier.findMany({ where: opts.activeOnly ? { active: true } : undefined, orderBy: [{ active: "desc" }, { name: "asc" }] });

/** Finds a carrier by name (any case) or makes it. Used by sheet imports and rate-request replies. */
export async function carrierByName(tx: Tx, ctx: Ctx, name: string, mode?: ShipmentMode | null) {
  const clean = name.trim().slice(0, 120);
  const found = await tx.carrier.findFirst({ where: { name: { equals: clean, mode: "insensitive" } } });
  if (found) return found;
  return tx.carrier.create({ data: { tenantId: ctx.tenantId, name: clean, mode: mode ?? null } });
}

export function rateData(input: RateInput) {
  return {
    carrierId: input.carrierId ?? null,
    mode: input.mode,
    origin: input.origin,
    destination: input.destination,
    equipment: input.equipment,
    basis: input.basis,
    currency: input.currency,
    buyAmount: input.buyAmount,
    minAmount: input.minAmount ?? 0,
    charges: (input.charges ?? []) satisfies Prisma.InputJsonValue,
    transitDays: input.transitDays ?? null,
    validFrom: parseDay(input.validFrom),
    validTo: parseDay(input.validTo),
    notes: blank(input.notes),
  };
}

export async function createRate(tx: Tx, ctx: Ctx, input: RateInput, extra: { source?: RateSource; sheetId?: string | null } = {}) {
  const row = await tx.rate.create({ data: { tenantId: ctx.tenantId, ...rateData(input), source: extra.source ?? "MANUAL", sheetId: extra.sheetId ?? null } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "rate.create", entity: "rate", entityId: row.id, after: { origin: row.origin, destination: row.destination, buyAmount: row.buyAmount, source: row.source } });
  return row;
}

export async function updateRate(tx: Tx, ctx: Ctx, id: string, input: RateInput): Promise<boolean> {
  const before = await tx.rate.findUnique({ where: { id }, select: { buyAmount: true } });
  if (!before) return false;
  await tx.rate.update({ where: { id }, data: { ...rateData(input), updatedAt: new Date() } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "rate.update", entity: "rate", entityId: id, before, after: { buyAmount: input.buyAmount } });
  return true;
}

export async function archiveRate(tx: Tx, ctx: Ctx, id: string, active = false): Promise<boolean> {
  const res = await tx.rate.updateMany({ where: { id }, data: { active, updatedAt: new Date() } });
  if (res.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: active ? "rate.restore" : "rate.archive", entity: "rate", entityId: id });
  return res.count > 0;
}

export type RateSearch = { mode?: string; origin?: string; destination?: string; equipment?: string; carrierId?: string; on?: string; includeExpired?: boolean; includeArchived?: boolean; limit?: number };

const withCarrier = { carrier: { select: { id: true, name: true, code: true } } } as const;
export type RateRow = Prisma.RateGetPayload<{ include: typeof withCarrier }>;

/**
 * Rates for a lane. Place matching is loose ("Nhava Sheva" finds "Nhava Sheva (INNSA)") so it is done here rather than
 * in SQL; the database narrows by mode and status first, which keeps the candidate set small.
 */
export async function searchRates(tx: Tx, q: RateSearch): Promise<RateRow[]> {
  const rows = await tx.rate.findMany({
    where: {
      mode: q.mode || undefined,
      active: q.includeArchived ? undefined : true,
      carrierId: q.carrierId || undefined,
      equipment: q.equipment ? { equals: q.equipment.trim(), mode: "insensitive" } : undefined,
    },
    include: withCarrier,
    orderBy: [{ updatedAt: "desc" }],
    take: 5000,
  });
  return rows
    .filter((r) => (q.origin ? placeMatches(r.origin, q.origin) : true) && (q.destination ? placeMatches(r.destination, q.destination) : true))
    .filter((r) => q.includeExpired || !q.on || validOn(r, q.on))
    .slice(0, q.limit ?? 500);
}

export type PricedOption = {
  rate: RateRow;
  quantity: number;
  cost: number;
  sell: number;
  margin: number;
  minimumApplied: boolean;
  markupBp: number;
};

/** Each matching rate priced for a quantity, cheapest first, with the sell price at the given markup. Same currency only. */
export function priceOptions(rates: readonly RateRow[], quantity: number, markupBp: number, currency?: string): PricedOption[] {
  return rates
    .filter((r) => !currency || r.currency === currency)
    .flatMap((rate) => {
      try {
        const c = rateCost({ ...rate, carrierName: rate.carrier?.name }, quantity);
        const sell = sellTotal(quoteLinesFromRate({ ...rate, carrierName: rate.carrier?.name }, quantity, markupBp));
        return [{ rate, quantity, cost: c.total, sell, margin: sell - c.total, minimumApplied: c.minimumApplied, markupBp }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.cost - b.cost);
}

/** Rates that run out within `days` days, soonest first: the "renew these" list. */
export async function expiringRates(tx: Tx, today: string, days = 14) {
  const from = parseDay(today)!;
  const to = new Date(from.getTime() + days * 86_400_000);
  return tx.rate.findMany({ where: { active: true, validTo: { gte: from, lte: to } }, include: withCarrier, orderBy: { validTo: "asc" }, take: 50 });
}
