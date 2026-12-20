import type { Tx } from "@/db";
import type { OfficeInput } from "@/lib/schemas";
import { audit } from "./shared";

type Ctx = { tenantId: string; actorId: string | null };
const blank = (v: string | null | undefined) => (v && v.trim() !== "" ? v.trim() : null);

export async function saveOffice(tx: Tx, ctx: Ctx, id: string | null, input: OfficeInput) {
  const data = { name: input.name, code: blank(input.code)?.toUpperCase() ?? null, kind: input.kind, country: blank(input.country), email: blank(input.email)?.toLowerCase() ?? null, markupBp: input.markupBp ?? null };
  const row = id ? await tx.office.update({ where: { id }, data }) : await tx.office.create({ data: { tenantId: ctx.tenantId, ...data } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: id ? "office.update" : "office.create", entity: "office", entityId: row.id, after: data });
  return row;
}

/** Turning an office off signs its people out (getAuth refuses them) but keeps every record. */
export async function setOfficeActive(tx: Tx, ctx: Ctx, id: string, active: boolean) {
  const res = await tx.office.updateMany({ where: { id }, data: { active } });
  if (res.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: active ? "office.activate" : "office.deactivate", entity: "office", entityId: id });
  return res.count > 0;
}

/** Puts a team member in an office (they then see only its records) or back at head office (null). */
export async function assignMemberOffice(tx: Tx, ctx: Ctx, membershipId: string, officeId: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const m = await tx.membership.findUnique({ where: { id: membershipId }, select: { id: true, officeId: true, role: { select: { permissions: true } } } });
  if (!m) return { ok: false, error: "That team member no longer exists." };
  if (officeId && !(await tx.office.findUnique({ where: { id: officeId }, select: { id: true } }))) return { ok: false, error: "That office no longer exists." };
  if (officeId && m.role.permissions.includes("team.manage") && membershipId === (await ownMembership(tx, ctx))) return { ok: false, error: "You can't move yourself into an office: you would lose sight of the rest of the business. Ask another owner." };
  await tx.membership.update({ where: { id: membershipId }, data: { officeId } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "membership.office", entity: "membership", entityId: membershipId, before: { officeId: m.officeId }, after: { officeId } });
  return { ok: true };
}

async function ownMembership(tx: Tx, ctx: Ctx) {
  if (!ctx.actorId) return null;
  return (await tx.membership.findFirst({ where: { userId: ctx.actorId }, select: { id: true } }))?.id ?? null;
}

/** Moves a record to an office (or to head office). Only someone who sees every office can do this. */
export async function moveToOffice(tx: Tx, ctx: Ctx, kind: "quote" | "shipment" | "invoice", id: string, officeId: string | null): Promise<boolean> {
  if (officeId && !(await tx.office.findUnique({ where: { id: officeId }, select: { id: true } }))) return false;
  const res = kind === "quote" ? await tx.quote.updateMany({ where: { id }, data: { officeId } }) : kind === "shipment" ? await tx.shipment.updateMany({ where: { id }, data: { officeId } }) : await tx.freightInvoice.updateMany({ where: { id }, data: { officeId } });
  if (res.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: `${kind}.office`, entity: kind, entityId: id, after: { officeId } });
  return res.count > 0;
}
