import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { testDatabaseBlockedReason } from "@/lib/live-guard";

/**
 * Two connections, on purpose:
 *  - app:   a role without BYPASSRLS. Every tenant query runs through withTenant(), which pins the
 *           tenant for the transaction so row-level security can enforce isolation.
 *  - admin: the table owner. Used only for login lookups, tenant provisioning and migrations.
 */
export const LOCAL_APP_URL = "postgres://freight_app:freight_app@127.0.0.1:54320/freight";
export const LOCAL_ADMIN_URL = "postgres://postgres@127.0.0.1:54320/freight";

type Handles = { app?: PrismaClient; admin?: PrismaClient };

// Cached on globalThis so Next.js hot reloads do not open a new pool every time.
const g = globalThis as unknown as { __freightDb?: Handles };
const handles: Handles = (g.__freightDb ??= {});

function url(envName: "DATABASE_URL" | "ADMIN_DATABASE_URL", fallback: string): string {
  const value = process.env[envName];
  // Under vitest the only database that may ever be reached is the throwaway test one.
  if (process.env.VITEST) {
    const reason = testDatabaseBlockedReason(value ?? fallback);
    if (reason) throw new Error(`Refusing to connect while testing: ${reason}`);
  }
  if (value) return value;
  if (process.env.NODE_ENV === "production") throw new Error(`${envName} is required in production`);
  return fallback;
}

/**
 * node-postgres closes idle connections after 10 seconds by default. With a remote database (Neon, Supabase, ...)
 * every request after a quiet moment then paid for a brand-new TCP + TLS + auth handshake, several round trips,
 * before its first query. Keeping connections open for minutes removes that. Keep-alive stops firewalls and
 * poolers from silently dropping them in the meantime.
 */
const POOL_OPTIONS = {
  idleTimeoutMillis: 5 * 60_000,
  connectionTimeoutMillis: 15_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
} as const;

function connect(connectionString: string, max: number) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max, ...POOL_OPTIONS }) });
}

export function appDb(): PrismaClient {
  return (handles.app ??= connect(url("DATABASE_URL", LOCAL_APP_URL), 10));
}

export function adminDb(): PrismaClient {
  return (handles.admin ??= connect(url("ADMIN_DATABASE_URL", LOCAL_ADMIN_URL), 5));
}

/** Opens one connection to each database ahead of the first request (and wakes a sleeping serverless database). Never throws. */
export async function warmDb(): Promise<void> {
  await Promise.allSettled([appDb().$queryRaw`select 1`, adminDb().$queryRaw`select 1`]);
}

export async function closeDb() {
  await handles.app?.$disconnect();
  await handles.admin?.$disconnect();
  handles.app = undefined;
  handles.admin = undefined;
}

/** The client handed to code running inside a transaction. */
export type Tx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Interactive transactions default to a 5s limit, which the seed script and big syncs can exceed.
const TX_OPTIONS = { maxWait: 10_000, timeout: 60_000 };

/**
 * Runs `fn` in a transaction scoped to one tenant. All tenant data access goes through here.
 * The tenant is set with set_config(..., true), so it lasts for this transaction only and can never
 * leak onto another request that reuses the pooled connection.
 */
export type TenantScope = string | { tenantId: string; officeId?: string | null };

/**
 * A scope can also carry an office: then a second, restrictive row-level policy hides other offices' quotes, shipments,
 * invoices and rate requests, and new rows default to that office. People without an office see the whole workspace.
 */
export async function withTenant<T>(scope: TenantScope, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const tenantId = typeof scope === "string" ? scope : scope.tenantId;
  const officeId = typeof scope === "string" ? null : (scope.officeId ?? null);
  if (!UUID.test(tenantId)) throw new Error("withTenant: invalid tenant id");
  if (officeId !== null && !UUID.test(officeId)) throw new Error("withTenant: invalid office id");
  return appDb().$transaction(async (tx) => {
    await tx.$executeRaw`select set_config('app.tenant_id', ${tenantId}, true), set_config('app.office_id', ${officeId ?? ""}, true)`;
    return fn(tx);
  }, TX_OPTIONS);
}

/** Same as the admin client's $transaction, with the longer limits. */
export function adminTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return adminDb().$transaction(fn, TX_OPTIONS);
}

const LOCKABLE = { voyages: "voyages", bookings: "bookings", invoices: "invoices", manifest_entries: "manifest_entries", quotes: "quotes" } as const;

/** `select ... for update` on one row. Prisma has no row-lock API, so locking is a raw query; the caller then reads the row normally. */
export async function lockRow(tx: Tx, table: keyof typeof LOCKABLE, id: string): Promise<void> {
  await tx.$queryRaw`select id from ${Prisma.raw(`"${LOCKABLE[table]}"`)} where id = ${id}::uuid for update`;
}

/** A Postgres unique-violation, however Prisma surfaced it. */
export function isUniqueViolation(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code === "P2002";
  const code = (e: unknown) => (typeof e === "object" && e && "code" in e ? (e as { code?: unknown }).code : undefined);
  return code(error) === "23505" || code((error as { cause?: unknown } | null)?.cause) === "23505";
}
