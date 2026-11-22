-- Migration 11: Customer quote link columns
-- Adds nullable tracking/acceptance columns to quotes for the /q/<code> customer link feature.
-- No new table, so the existing RLS policy (quotes_tenant_isolation) already covers these columns.
--
-- Column grants are handled in src/db/migrate.ts via the broad
-- "grant select, insert, update, delete on all tables" for freight_app,
-- then column-specific revokes/grants for sensitive tables.
-- Since `quotes` is not in the revoke list, all new columns are automatically accessible.

ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "sent_at"         TIMESTAMPTZ(6);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "viewed_at"       TIMESTAMPTZ(6);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "accepted_at"     TIMESTAMPTZ(6);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "accepted_by_name" TEXT;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "accepted_ip"     TEXT;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "decline_reason"  TEXT;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "terms_hash"      TEXT;
