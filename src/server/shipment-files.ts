import { randomUUID } from "node:crypto";
import { withTenant, type TenantScope, type Tx } from "@/db";
import { checkFile, MAX_FILES_PER_SHIPMENT } from "@/lib/shipment-files";
import { audit } from "./shared";
import { putFile, removeFile, StorageError } from "./storage";

export type FileOwner = { actorId: string; shared: boolean } | { portalEmail: string };
type Result = { ok: true; id: string; name: string } | { ok: false; error: string };

/** Total per workspace, so one can't fill the disk for everyone. */
const quotaBytes = () => (Number(process.env.FILES_TENANT_LIMIT_MB) || 1024) * 1024 * 1024;

/**
 * Stores the bytes first, then the row; if the row can't be saved the bytes are removed again. `canUse` decides, inside
 * the tenant's transaction, whether this person may add to this shipment.
 */
export async function addShipmentFile(scope: TenantScope, shipmentId: string, file: File, owner: FileOwner, canUse: (tx: Tx) => Promise<boolean>): Promise<Result> {
  const checked = checkFile(file.name, file.size);
  if (!checked.ok) return checked;
  const tenantId = typeof scope === "string" ? scope : scope.tenantId;
  const problem = await withTenant(scope, async (tx) => {
    if (!(await canUse(tx))) return "That shipment isn't available.";
    if ((await tx.shipmentFile.count({ where: { shipmentId } })) >= MAX_FILES_PER_SHIPMENT) return `A shipment can hold ${MAX_FILES_PER_SHIPMENT} files. Remove one first.`;
    const used = (await tx.shipmentFile.aggregate({ _sum: { size: true } }))._sum.size ?? 0;
    return used + file.size > quotaBytes() ? "Your file storage is full. Remove some files first." : null;
  });
  if (problem) return { ok: false, error: problem };

  const storageKey = `${tenantId}/${randomUUID()}`;
  try {
    await putFile(storageKey, Buffer.from(await file.arrayBuffer()), checked.mimeType);
  } catch (e) {
    console.error("file upload failed", e);
    return { ok: false, error: e instanceof StorageError ? e.message : "The file couldn't be saved. Please try again." };
  }
  try {
    const staff = "actorId" in owner;
    const row = await withTenant(scope, async (tx) => {
      const row = await tx.shipmentFile.create({
        data: { tenantId, shipmentId, name: checked.name, mimeType: checked.mimeType, size: file.size, storageKey, shared: staff ? owner.shared : false, uploadedBy: staff ? owner.actorId : null, uploadedByEmail: staff ? null : owner.portalEmail },
      });
      await audit(tx, { tenantId, actorId: staff ? owner.actorId : null, action: "shipment_file.add", entity: "shipment", entityId: shipmentId, after: { name: row.name, size: row.size } });
      return row;
    });
    return { ok: true, id: row.id, name: row.name };
  } catch (e) {
    console.error("file row failed", e);
    await removeFile(storageKey).catch(() => undefined);
    return { ok: false, error: "The file couldn't be saved. Please try again." };
  }
}

export async function setFileShared(tx: Tx, ctx: { tenantId: string; actorId: string }, id: string, shared: boolean) {
  const f = await tx.shipmentFile.findUnique({ where: { id } });
  if (!f) return false;
  await tx.shipmentFile.update({ where: { id }, data: { shared } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: shared ? "shipment_file.share" : "shipment_file.unshare", entity: "shipment", entityId: f.shipmentId, after: { name: f.name } });
  return true;
}

export async function deleteShipmentFile(scope: TenantScope, actorId: string, id: string): Promise<boolean> {
  const tenantId = typeof scope === "string" ? scope : scope.tenantId;
  const f = await withTenant(scope, async (tx) => {
    const f = await tx.shipmentFile.findUnique({ where: { id } });
    if (!f) return null;
    await tx.shipmentFile.delete({ where: { id } });
    await audit(tx, { tenantId, actorId, action: "shipment_file.delete", entity: "shipment", entityId: f.shipmentId, before: { name: f.name } });
    return f;
  });
  if (!f) return false;
  await removeFile(f.storageKey).catch((e) => console.error("file bytes not removed", e));
  return true;
}

/** Files a portal customer may see on a shipment they can already see: shared ones, and their own uploads. */
export const visibleToCustomer = (email: string) => ({ OR: [{ shared: true }, { uploadedByEmail: email }] });
