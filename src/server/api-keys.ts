import { createHash, randomBytes } from "node:crypto";
import { adminDb, type Tx } from "@/db";
import { billingAccess, type BillingStatus } from "@/lib/billing";
import { audit } from "./shared";
import { throttle } from "./throttle";

/**
 * API keys look like "hl_live_<32 random characters>". Only a SHA-256 of the key is stored; the key itself is shown
 * once, when it is made. Keys act for the whole workspace (head office), never for one person.
 */
const PREFIX = "hl_live_";
export const hashKey = (key: string) => createHash("sha256").update(key, "utf8").digest("hex");

export function generateKey() {
  const key = `${PREFIX}${randomBytes(24).toString("base64url")}`;
  return { key, prefix: key.slice(0, PREFIX.length + 6), hash: hashKey(key) };
}

type Ctx = { tenantId: string; actorId: string | null };

export async function createApiKey(tx: Tx, ctx: Ctx, name: string) {
  const g = generateKey();
  const row = await tx.apiKey.create({ data: { tenantId: ctx.tenantId, name: name.trim().slice(0, 80) || "API key", prefix: g.prefix, keyHash: g.hash, createdBy: ctx.actorId }, select: { id: true, name: true, prefix: true } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "api_key.create", entity: "api_key", entityId: row.id, after: { name: row.name, prefix: row.prefix } });
  return { row, key: g.key };
}

export async function revokeApiKey(tx: Tx, ctx: Ctx, id: string) {
  const res = await tx.apiKey.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (res.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "api_key.revoke", entity: "api_key", entityId: id });
  return res.count > 0;
}

export type ApiCaller = { tenantId: string; keyId: string; currency: string; timeZone: string };
export type ApiAuthResult = { ok: true; caller: ApiCaller } | { ok: false; status: number; code: string; message: string; retryAfter?: number };

export const API_RATE_LIMIT = { requests: 600, windowMs: 60_000 };

/** Checks "Authorization: Bearer hl_live_..." and the workspace behind it. */
export async function authenticateApiKey(header: string | null): Promise<ApiAuthResult> {
  const m = header?.match(/^Bearer\s+(hl_live_[A-Za-z0-9_-]{20,})$/);
  if (!m) return { ok: false, status: 401, code: "unauthorized", message: "Send your API key as: Authorization: Bearer hl_live_..." };
  const row = await adminDb().apiKey.findUnique({ where: { keyHash: hashKey(m[1]!) }, select: { id: true, tenantId: true, revokedAt: true, lastUsedAt: true, tenant: { select: { status: true, baseCurrency: true, timeZone: true, workspaceKind: true, billingStatus: true, trialEndsAt: true, currentPeriodEnd: true, pastDueSince: true } } } });
  if (!row || row.revokedAt) return { ok: false, status: 401, code: "unauthorized", message: "That API key isn't valid." };
  const t = row.tenant;
  if (t.status !== "active") return { ok: false, status: 403, code: "suspended", message: "This workspace is suspended." };
  if (billingAccess({ status: t.billingStatus as BillingStatus, trialEndsAt: t.trialEndsAt, currentPeriodEnd: t.currentPeriodEnd, pastDueSince: t.pastDueSince }).level !== "full") return { ok: false, status: 402, code: "subscription_required", message: "The workspace's subscription has lapsed." };
  const limit = await throttle(`api:${row.id}`, API_RATE_LIMIT.requests, API_RATE_LIMIT.windowMs);
  if (!limit.allowed) return { ok: false, status: 429, code: "rate_limited", message: "Too many requests.", retryAfter: limit.retryAfterSeconds };
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 5 * 60_000) await adminDb().apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  return { ok: true, caller: { tenantId: row.tenantId, keyId: row.id, currency: t.baseCurrency, timeZone: t.timeZone } };
}
