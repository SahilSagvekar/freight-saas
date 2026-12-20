import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

/**
 * Applies migrations in NUMERIC order (0, 1, 2 ... 10, 11). Prisma sorts folder names as text, so on a fresh
 * database it ran 10_ before 2_..9_ and failed. Each migration runs in a transaction and is recorded in
 * _prisma_migrations exactly as Prisma records it, so `prisma migrate deploy` afterwards finds nothing to do.
 * A migration left half-done by an earlier failed attempt is marked rolled back and run again (they are idempotent).
 */
export async function applyInOrder(adminUrl: string) {
  const dir = path.resolve(process.cwd(), "prisma/migrations");
  const names = fs
    .readdirSync(dir)
    .filter((n) => /^\d+_/.test(n) && fs.existsSync(path.join(dir, n, "migration.sql")))
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" VARCHAR(36) PRIMARY KEY NOT NULL, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`);
    const done = new Set(
      (await client.query(`select migration_name from "_prisma_migrations" where finished_at is not null and rolled_back_at is null`)).rows.map((r) => r.migration_name as string),
    );
    for (const name of names) {
      if (done.has(name)) continue;
      const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      console.log(`Applying ${name}`);
      await client.query("BEGIN");
      try {
        await client.query(`update "_prisma_migrations" set rolled_back_at = now() where migration_name = $1 and finished_at is null and rolled_back_at is null`, [name]);
        await client.query(sql);
        await client.query(
          `insert into "_prisma_migrations" (id, checksum, finished_at, migration_name, started_at, applied_steps_count) values ($1, $2, now(), $3, now(), 1)`,
          [randomUUID(), checksum, name],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${name} failed: ${(error as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
}

/**
 * Applies Prisma migrations as the table owner, then (re)applies the app role's privileges.
 * The app role gets plain data access plus column-level limits; row-level security does the isolation.
 */
export async function runMigrations(adminUrl: string, appRole = "freight_app") {
  await applyInOrder(adminUrl);
  const cli = path.resolve(process.cwd(), "node_modules/prisma/build/index.js");
  execFileSync(process.execPath, [cli, "migrate", "deploy"], {
    cwd: process.cwd(),
    env: { ...process.env, ADMIN_DATABASE_URL: adminUrl },
    stdio: "pipe",
  });

  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    const role = `"${appRole.replace(/"/g, '""')}"`;
    await client.query(`grant usage on schema public to ${role}`);
    await client.query(`grant select, insert, update, delete on all tables in schema public to ${role}`);

    // Throttle counters are platform-level; tenant code has no business reading or resetting them.
    await client.query(`revoke all on table rate_limits from ${role}`);

    // Users are managed by the platform (admin connection), never by tenant code.
    await client.query(`revoke all on table users from ${role}`);
    await client.query(`grant select (id, email, name, phone, created_at, sessions_valid_from) on table users to ${role}`);

    // Tenants are provisioned by the platform; a tenant may edit only its own display settings.
    await client.query(`revoke all on table tenants from ${role}`);
    await client.query(`grant select on table tenants to ${role}`);
    await client.query(`grant update (name, locale, time_zone) on table tenants to ${role}`);

    // Portal customers' passwords are set and checked through the admin connection only, like staff passwords.
    await client.query(`revoke all on table portal_users from ${role}`);
    await client.query(`grant select (id, tenant_id, email, name, company, status, sessions_valid_from, last_login_at, created_at) on table portal_users to ${role}`);
    await client.query(`grant insert (id, tenant_id, email, name, company, status, sessions_valid_from, last_login_at, created_at) on table portal_users to ${role}`);
    await client.query(`grant update (name, company, status, sessions_valid_from) on table portal_users to ${role}`);
    await client.query(`grant delete on table portal_users to ${role}`);
  } finally {
    await client.end();
  }
}

// CLI: npm run db:migrate
const invokedDirectly = process.argv[1]?.endsWith("migrate.ts");
if (invokedDirectly) {
  // Same database as the app: read .env like Next.js does (a variable already set in the shell still wins).
  if (fs.existsSync(".env")) process.loadEnvFile(".env");
  const adminUrl = process.env.ADMIN_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54320/freight";
  const where = (() => { try { const u = new URL(adminUrl); return `${u.hostname}/${u.pathname.slice(1)}`; } catch { return "?"; } })();
  console.log(`Migrating database ${where}`);
  runMigrations(adminUrl)
    .then(() => console.log(`Migrations applied to ${where}`))
    .catch((error) => {
      console.error(error.stderr?.toString() || error);
      process.exit(1);
    });
}
