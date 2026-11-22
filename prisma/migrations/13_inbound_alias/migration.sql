-- Migration 13: Optional per-tenant inbound email address
-- Adds inbound_alias to tenants so an operator can receive a dedicate inbound address.
-- Guards: alias must be unique across all tenants; null means the feature is disabled for that tenant.

ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "inbound_alias" TEXT;

-- Unique index so alias lookups are fast and no two tenants share the same address.
CREATE UNIQUE INDEX IF NOT EXISTS "tenants_inbound_alias_idx" ON "tenants"("inbound_alias") WHERE "inbound_alias" IS NOT NULL;

-- Column grant: freight_app reads the alias for routing; it must NOT write it (aliases are set by the
-- platform admin who provisions tenants). The broad grant in migrate.ts already covers SELECT on tenants.
-- The revoke/grant block in migrate.ts also does: revoke all on tenants, then grant select, then
-- grant update(name, locale, time_zone). We add inbound_alias to the update list there.
