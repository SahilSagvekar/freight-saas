import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { adminDb } from "@/db";
import type { Permission, WorkspaceKind } from "@/lib/domain";
import { billingAccess, type Access, type BillingStatus } from "@/lib/billing";
import { SESSION_COOKIE, sessionStillValid, verifySessionFull } from "@/lib/session";

/** An outside agent never runs your workspace or handles your buy rates, whatever role they were given. */
const NOT_FOR_AGENTS: Permission[] = ["rates.manage", "settings.manage", "team.manage"];
export const permissionsFor = (granted: readonly Permission[], officeKind?: string | null): Set<Permission> => new Set(officeKind === "AGENT" ? granted.filter((p) => !NOT_FOR_AGENTS.includes(p)) : granted);

export type AuthContext = {
  userId: string;
  tenantId: string;
  membershipId: string;
  /** Set when this person belongs to one office or agent: they then see only that office's records. */
  officeId: string | null;
  office: { id: string; name: string; kind: string; markupBp: number | null } | null;
  name: string;
  email: string;
  roleName: string;
  permissions: Set<Permission>;
  tenant: { id: string; name: string; baseCurrency: string; locale: string; timeZone: string; plan: string; billingStatus: BillingStatus; stripeAccountId: string | null; workspaceKind: WorkspaceKind };
  billing: Access;
};

/**
 * The signed cookie only says who the user claims to be; permissions are always re-read from the database,
 * so removing someone's access or changing their role takes effect on their very next request.
 */
export const getAuth = cache(async (): Promise<AuthContext | null> => {
  const store = await cookies();
  const verified = await verifySessionFull(store.get(SESSION_COOKIE)?.value);
  if (!verified) return null;
  const { session, issuedAt } = verified;

  // One statement, one round trip. This used to open a transaction on the restricted role (BEGIN, set tenant, two
  // queries, COMMIT = five round trips) on EVERY request, which dominates page time when the database is remote.
  // It is safe to read as the owner because the lookup is pinned to the tenant AND membership ids from the signed
  // cookie, and only these columns are selected (never users.password_hash).
  const found = await adminDb().membership.findFirst({
    where: { id: session.mid, tenantId: session.tid },
    select: {
      status: true,
      userId: true,
      office: { select: { id: true, name: true, kind: true, markupBp: true, active: true } },
      role: { select: { permissions: true, name: true } },
      user: { select: { name: true, email: true, sessionsValidFrom: true } },
      tenant: true,
    },
  });
  const loaded = found && {
    row: {
      status: found.status,
      userId: found.userId,
      permissions: found.role.permissions,
      roleName: found.role.name,
      name: found.user.name,
      email: found.user.email,
      sessionsValidFrom: found.user.sessionsValidFrom,
      office: found.office,
    },
    tenant: found.tenant,
  };

  if (!loaded || loaded.row.status !== "active" || loaded.row.userId !== session.uid || !sessionStillValid(issuedAt, loaded.row.sessionsValidFrom) || loaded.tenant.status !== "active" || (loaded.row.office && !loaded.row.office.active)) return null;
  return {
    userId: session.uid,
    tenantId: session.tid,
    membershipId: session.mid,
    officeId: loaded.row.office?.id ?? null,
    office: loaded.row.office ? { id: loaded.row.office.id, name: loaded.row.office.name, kind: loaded.row.office.kind, markupBp: loaded.row.office.markupBp } : null,
    name: loaded.row.name,
    email: loaded.row.email,
    roleName: loaded.row.roleName,
    permissions: permissionsFor(loaded.row.permissions as Permission[], loaded.row.office?.kind),
    tenant: {
      id: loaded.tenant.id,
      name: loaded.tenant.name,
      baseCurrency: loaded.tenant.baseCurrency,
      locale: loaded.tenant.locale,
      timeZone: loaded.tenant.timeZone,
      plan: loaded.tenant.plan,
      billingStatus: loaded.tenant.billingStatus as BillingStatus,
      stripeAccountId: loaded.tenant.stripeAccountId,
      workspaceKind: loaded.tenant.workspaceKind === "freight" ? "freight" : "ferry",
    },
    billing: billingAccess({
      status: loaded.tenant.billingStatus as BillingStatus,
      trialEndsAt: loaded.tenant.trialEndsAt,
      currentPeriodEnd: loaded.tenant.currentPeriodEnd,
      pastDueSince: loaded.tenant.pastDueSince,
    }),
  };
});

export async function requireAuth(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  return auth;
}

export const can = (auth: AuthContext, permission: Permission) => auth.permissions.has(permission);

/** For pages: send people without the permission to a friendly explanation instead of an error. */
export async function requirePermission(permission: Permission): Promise<AuthContext> {
  const auth = await requireAuth();
  if (!can(auth, permission)) redirect("/app/no-access");
  return auth;
}

/**
 * False for people in an outside agent's office. They sell at your sell price: buy rates, costs, margins, carriers'
 * answers, other customers and website inquiries stay with your own staff.
 */
export const isInternal = (auth: AuthContext) => auth.office?.kind !== "AGENT";

/** requirePermission, for screens that outside agents must not see. */
export async function requireInternal(permission: Permission): Promise<AuthContext> {
  const auth = await requirePermission(permission);
  if (!isInternal(auth)) redirect("/app/no-access");
  return auth;
}

/**
 * For anything that changes data. Same as requirePermission, plus: when the operator's trial or subscription has
 * lapsed they can still look around and export, but not sell, so this sends them to the billing page instead.
 */
export async function requireWrite(permission: Permission): Promise<AuthContext> {
  const auth = await requirePermission(permission);
  if (auth.billing.level !== "full") redirect("/app/billing?locked=1");
  return auth;
}

/** requireWrite, for changes that outside agents must not make. */
export async function requireInternalWrite(permission: Permission): Promise<AuthContext> {
  const auth = await requireWrite(permission);
  if (!isInternal(auth)) redirect("/app/no-access");
  return auth;
}
