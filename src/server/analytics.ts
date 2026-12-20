import type { Tx } from "@/db";

/**
 * Freight analytics for a period. Volumes are small for the businesses we serve (thousands of quotes, not millions),
 * so rows are fetched once and grouped here, which keeps every figure easy to check against the lists.
 * Money is never added across currencies: every money figure is keyed by currency.
 */
export type Money = Record<string, number>;
const add = (m: Money, currency: string, n: number) => void (m[currency] = (m[currency] ?? 0) + n);

export type QuoteFunnel = { created: number; sent: number; accepted: number; rejected: number; open: number; winRateBp: number | null; acceptedValue: Money; acceptedMargin: Money };
export type LaneRow = { lane: string; mode: string; quotes: number; accepted: number; winRateBp: number | null; value: Money; margin: Money };
export type CustomerRow = { customer: string; invoices: number; invoiced: Money; paid: Money; outstanding: Money; margin: Money };
export type PersonRow = { userId: string | null; name: string; quotes: number; accepted: number; rejected: number; winRateBp: number | null; value: Money };
export type OfficeRow = { officeId: string | null; name: string; quotes: number; accepted: number; value: Money; invoiced: Money };
export type MonthRow = { month: string; created: number; accepted: number };

export type Analytics = { funnel: QuoteFunnel; lanes: LaneRow[]; customers: CustomerRow[]; people: PersonRow[]; offices: OfficeRow[]; months: MonthRow[]; shipments: { created: number; delivered: number; byMode: Record<string, number> } };

const winRate = (accepted: number, rejected: number) => (accepted + rejected > 0 ? Math.round((accepted * 10_000) / (accepted + rejected)) : null);
const margin = (q: { subtotal: number; costTotal: number }) => (q.costTotal > 0 ? q.subtotal - q.costTotal : 0);
const byValue = (m: Money) => Object.values(m).reduce((a, b) => a + b, 0);

export async function freightAnalytics(tx: Tx, range: { from: Date; to: Date }): Promise<Analytics> {
  const where = { createdAt: { gte: range.from, lt: range.to } };
  const [quotes, invoices, shipments, offices] = await Promise.all([
    tx.quote.findMany({ where, select: { status: true, origin: true, destination: true, mode: true, currency: true, subtotal: true, costTotal: true, createdBy: true, officeId: true, createdAt: true, customerCompany: true, customerName: true }, take: 20_000 }),
    tx.freightInvoice.findMany({ where: { issuedOn: { gte: range.from, lt: range.to }, status: { not: "VOID" } }, select: { status: true, customerCompany: true, customerName: true, currency: true, total: true, subtotal: true, costTotal: true, officeId: true }, take: 20_000 }),
    tx.shipment.findMany({ where, select: { status: true, mode: true }, take: 20_000 }),
    tx.office.findMany({ select: { id: true, name: true } }),
  ]);
  const userIds = [...new Set(quotes.map((q) => q.createdBy).filter((x): x is string => Boolean(x)))];
  const users = userIds.length ? await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [];
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const officeName = new Map(offices.map((o) => [o.id, o.name]));

  const funnel: QuoteFunnel = { created: quotes.length, sent: 0, accepted: 0, rejected: 0, open: 0, winRateBp: null, acceptedValue: {}, acceptedMargin: {} };
  const lanes = new Map<string, LaneRow>();
  const laneRejected = new Map<string, number>();
  const people = new Map<string, PersonRow>();
  const officeRows = new Map<string, OfficeRow>();
  const months = new Map<string, MonthRow>();
  const office = (id: string | null) => {
    const k = id ?? "-";
    if (!officeRows.has(k)) officeRows.set(k, { officeId: id, name: id ? (officeName.get(id) ?? "Removed office") : "Head office", quotes: 0, accepted: 0, value: {}, invoiced: {} });
    return officeRows.get(k)!;
  };

  for (const q of quotes) {
    const accepted = q.status === "ACCEPTED";
    const rejected = q.status === "REJECTED";
    if (q.status !== "DRAFT") funnel.sent++;
    if (q.status === "SENT") funnel.open++;
    if (accepted) {
      funnel.accepted++;
      add(funnel.acceptedValue, q.currency, q.subtotal);
      add(funnel.acceptedMargin, q.currency, margin(q));
    }
    if (rejected) funnel.rejected++;

    const laneKey = `${q.mode}|${q.origin.trim().toLowerCase()}|${q.destination.trim().toLowerCase()}`;
    if (!lanes.has(laneKey)) lanes.set(laneKey, { lane: `${q.origin} → ${q.destination}`, mode: q.mode, quotes: 0, accepted: 0, winRateBp: null, value: {}, margin: {} });
    const l = lanes.get(laneKey)!;
    l.quotes++;
    if (accepted) {
      l.accepted++;
      add(l.value, q.currency, q.subtotal);
      add(l.margin, q.currency, margin(q));
    }
    if (rejected) laneRejected.set(laneKey, (laneRejected.get(laneKey) ?? 0) + 1);

    const pk = q.createdBy ?? "-";
    if (!people.has(pk)) people.set(pk, { userId: q.createdBy, name: q.createdBy ? (userName.get(q.createdBy) ?? "Former team member") : "Before tracking", quotes: 0, accepted: 0, rejected: 0, winRateBp: null, value: {} });
    const p = people.get(pk)!;
    p.quotes++;
    if (accepted) {
      p.accepted++;
      add(p.value, q.currency, q.subtotal);
    }
    if (rejected) p.rejected++;

    const o = office(q.officeId);
    o.quotes++;
    if (accepted) {
      o.accepted++;
      add(o.value, q.currency, q.subtotal);
    }

    const m = q.createdAt.toISOString().slice(0, 7);
    if (!months.has(m)) months.set(m, { month: m, created: 0, accepted: 0 });
    months.get(m)!.created++;
    if (accepted) months.get(m)!.accepted++;
  }
  funnel.winRateBp = winRate(funnel.accepted, funnel.rejected);
  for (const [k, l] of lanes) l.winRateBp = winRate(l.accepted, laneRejected.get(k) ?? 0);
  for (const p of people.values()) p.winRateBp = winRate(p.accepted, p.rejected);

  const customers = new Map<string, CustomerRow>();
  for (const i of invoices) {
    const name = (i.customerCompany || i.customerName).trim();
    const k = name.toLowerCase();
    if (!customers.has(k)) customers.set(k, { customer: name, invoices: 0, invoiced: {}, paid: {}, outstanding: {}, margin: {} });
    const c = customers.get(k)!;
    c.invoices++;
    add(c.invoiced, i.currency, i.total);
    add(i.status === "PAID" ? c.paid : c.outstanding, i.currency, i.total);
    add(c.margin, i.currency, margin(i));
    add(office(i.officeId).invoiced, i.currency, i.total);
  }

  const byMode: Record<string, number> = {};
  for (const s of shipments) byMode[s.mode] = (byMode[s.mode] ?? 0) + 1;

  return {
    funnel,
    lanes: [...lanes.values()].sort((a, b) => byValue(b.value) - byValue(a.value) || b.quotes - a.quotes).slice(0, 25),
    customers: [...customers.values()].sort((a, b) => byValue(b.invoiced) - byValue(a.invoiced)).slice(0, 25),
    people: [...people.values()].sort((a, b) => b.accepted - a.accepted || b.quotes - a.quotes),
    offices: [...officeRows.values()].sort((a, b) => b.quotes - a.quotes),
    months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
    shipments: { created: shipments.length, delivered: shipments.filter((s) => s.status === "DELIVERED").length, byMode },
  };
}
