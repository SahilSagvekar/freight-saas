-- Forwarder upgrades: margins, rates and carriers, rate sheets, rate requests (RFQ), offices and agents,
-- customer portal logins, API keys and live tracking.
--
-- Office scoping: people tied to an office set app.office_id per transaction (see withTenant). A RESTRICTIVE policy then
-- hides other offices' quotes, shipments, invoices and rate requests, and new rows default to that office.
-- Every step is safe to run twice.

-- Permissions: whoever manages settings today also manages rates.
UPDATE "roles" SET "permissions" = array_append("permissions", 'rates.manage')
  WHERE 'settings.manage' = ANY("permissions") AND NOT ('rates.manage' = ANY("permissions"));
UPDATE "roles" SET "permissions" = array_append("permissions", 'rates.manage')
  WHERE "name" = 'Manager' AND "is_system" AND NOT ('rates.manage' = ANY("permissions"));

-- Margins
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "cost_total" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "created_by" UUID;
ALTER TABLE "freight_invoices" ADD COLUMN IF NOT EXISTS "cost_total" INTEGER NOT NULL DEFAULT 0;

-- Offices and agents
CREATE TABLE IF NOT EXISTS "offices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'OFFICE',
    "country" TEXT,
    "email" TEXT,
    "markup_bp" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "offices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "offices_kind_check" CHECK ("kind" IN ('OFFICE', 'AGENT')),
    CONSTRAINT "offices_markup_check" CHECK ("markup_bp" IS NULL OR ("markup_bp" >= 0 AND "markup_bp" <= 100000))
);
CREATE UNIQUE INDEX IF NOT EXISTS "offices_tenant_name_idx" ON "offices"("tenant_id", "name");
ALTER TABLE "offices" DROP CONSTRAINT IF EXISTS "offices_tenant_id_fkey";
ALTER TABLE "offices" ADD CONSTRAINT "offices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "offices" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "offices_tenant_isolation" ON "offices";
CREATE POLICY "offices_tenant_isolation" ON "offices" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "memberships" ADD COLUMN IF NOT EXISTS "office_id" UUID;
ALTER TABLE "memberships" DROP CONSTRAINT IF EXISTS "memberships_office_id_fkey";
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "office_id" UUID;
ALTER TABLE "quotes" ALTER COLUMN "office_id" SET DEFAULT (NULLIF(current_setting('app.office_id'::text, true), ''::text))::uuid;
CREATE INDEX IF NOT EXISTS "quotes_office_idx" ON "quotes"("office_id") WHERE "office_id" IS NOT NULL;
ALTER TABLE "quotes" DROP CONSTRAINT IF EXISTS "quotes_office_id_fkey";
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DROP POLICY IF EXISTS "quotes_office_scope" ON "quotes";
CREATE POLICY "quotes_office_scope" ON "quotes" AS RESTRICTIVE FOR ALL
  USING (nullif(current_setting('app.office_id', true), '') IS NULL OR office_id = nullif(current_setting('app.office_id', true), '')::uuid)
  WITH CHECK (nullif(current_setting('app.office_id', true), '') IS NULL OR office_id = nullif(current_setting('app.office_id', true), '')::uuid);
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "office_id" UUID;
ALTER TABLE "shipments" ALTER COLUMN "office_id" SET DEFAULT (NULLIF(current_setting('app.office_id'::text, true), ''::text))::uuid;
CREATE INDEX IF NOT EXISTS "shipments_office_idx" ON "shipments"("office_id") WHERE "office_id" IS NOT NULL;
ALTER TABLE "shipments" DROP CONSTRAINT IF EXISTS "shipments_office_id_fkey";
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DROP POLICY IF EXISTS "shipments_office_scope" ON "shipments";
CREATE POLICY "shipments_office_scope" ON "shipments" AS RESTRICTIVE FOR ALL
  USING (nullif(current_setting('app.office_id', true), '') IS NULL OR office_id = nullif(current_setting('app.office_id', true), '')::uuid)
  WITH CHECK (nullif(current_setting('app.office_id', true), '') IS NULL OR office_id = nullif(current_setting('app.office_id', true), '')::uuid);
ALTER TABLE "freight_invoices" ADD COLUMN IF NOT EXISTS "office_id" UUID;
ALTER TABLE "freight_invoices" ALTER COLUMN "office_id" SET DEFAULT (NULLIF(current_setting('app.office_id'::text, true), ''::text))::uuid;
CREATE INDEX IF NOT EXISTS "freight_invoices_office_idx" ON "freight_invoices"("office_id") WHERE "office_id" IS NOT NULL;
ALTER TABLE "freight_invoices" DROP CONSTRAINT IF EXISTS "freight_invoices_office_id_fkey";
ALTER TABLE "freight_invoices" ADD CONSTRAINT "freight_invoices_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DROP POLICY IF EXISTS "freight_invoices_office_scope" ON "freight_invoices";
CREATE POLICY "freight_invoices_office_scope" ON "freight_invoices" AS RESTRICTIVE FOR ALL
  USING (nullif(current_setting('app.office_id', true), '') IS NULL OR office_id = nullif(current_setting('app.office_id', true), '')::uuid)
  WITH CHECK (nullif(current_setting('app.office_id', true), '') IS NULL OR office_id = nullif(current_setting('app.office_id', true), '')::uuid);

-- Carriers and rates
CREATE TABLE IF NOT EXISTS "carriers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'CARRIER',
    "mode" TEXT,
    "code" TEXT,
    "email" TEXT,
    "contact_name" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "carriers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "carriers_kind_check" CHECK ("kind" IN ('CARRIER', 'AGENT', 'TRUCKER')),
    CONSTRAINT "carriers_mode_check" CHECK ("mode" IS NULL OR "mode" IN ('OCEAN', 'AIR', 'GROUND'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "carriers_tenant_name_idx" ON "carriers"("tenant_id", "name");
ALTER TABLE "carriers" DROP CONSTRAINT IF EXISTS "carriers_tenant_id_fkey";
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "carriers" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "carriers_tenant_isolation" ON "carriers";
CREATE POLICY "carriers_tenant_isolation" ON "carriers" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS "rate_sheets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "carrier_id" UUID,
    "filename" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PARSED',
    "method" TEXT NOT NULL,
    "rows" JSONB NOT NULL DEFAULT '[]',
    "warnings" JSONB NOT NULL DEFAULT '[]',
    "error" TEXT,
    "imported_count" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rate_sheets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rate_sheets_status_check" CHECK ("status" IN ('PARSED', 'IMPORTED', 'FAILED', 'DISCARDED')),
    CONSTRAINT "rate_sheets_method_check" CHECK ("method" IN ('TEMPLATE', 'AI'))
);
CREATE INDEX IF NOT EXISTS "rate_sheets_tenant_idx" ON "rate_sheets"("tenant_id", "created_at");
ALTER TABLE "rate_sheets" DROP CONSTRAINT IF EXISTS "rate_sheets_tenant_id_fkey";
ALTER TABLE "rate_sheets" ADD CONSTRAINT "rate_sheets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rate_sheets" DROP CONSTRAINT IF EXISTS "rate_sheets_carrier_id_fkey";
ALTER TABLE "rate_sheets" ADD CONSTRAINT "rate_sheets_carrier_id_fkey" FOREIGN KEY ("carrier_id") REFERENCES "carriers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rate_sheets" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rate_sheets_tenant_isolation" ON "rate_sheets";
CREATE POLICY "rate_sheets_tenant_isolation" ON "rate_sheets" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS "rates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "carrier_id" UUID,
    "mode" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "equipment" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "buy_amount" INTEGER NOT NULL,
    "min_amount" INTEGER NOT NULL DEFAULT 0,
    "charges" JSONB NOT NULL DEFAULT '[]',
    "transit_days" INTEGER,
    "valid_from" DATE,
    "valid_to" DATE,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "sheet_id" UUID,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rates_mode_check" CHECK ("mode" IN ('OCEAN', 'AIR', 'GROUND')),
    CONSTRAINT "rates_basis_check" CHECK ("basis" IN ('PER_CONTAINER', 'PER_CBM', 'PER_KG', 'PER_SHIPMENT', 'PER_TRUCK', 'PER_PALLET')),
    CONSTRAINT "rates_source_check" CHECK ("source" IN ('MANUAL', 'SHEET', 'REQUEST', 'LIVE')),
    CONSTRAINT "rates_amounts_check" CHECK ("buy_amount" >= 0 AND "min_amount" >= 0),
    CONSTRAINT "rates_validity_check" CHECK ("valid_from" IS NULL OR "valid_to" IS NULL OR "valid_to" >= "valid_from")
);
CREATE INDEX IF NOT EXISTS "rates_tenant_mode_idx" ON "rates"("tenant_id", "mode", "active");
ALTER TABLE "rates" DROP CONSTRAINT IF EXISTS "rates_tenant_id_fkey";
ALTER TABLE "rates" ADD CONSTRAINT "rates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rates" DROP CONSTRAINT IF EXISTS "rates_carrier_id_fkey";
ALTER TABLE "rates" ADD CONSTRAINT "rates_carrier_id_fkey" FOREIGN KEY ("carrier_id") REFERENCES "carriers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rates" DROP CONSTRAINT IF EXISTS "rates_sheet_id_fkey";
ALTER TABLE "rates" ADD CONSTRAINT "rates_sheet_id_fkey" FOREIGN KEY ("sheet_id") REFERENCES "rate_sheets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rates" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rates_tenant_isolation" ON "rates";
CREATE POLICY "rates_tenant_isolation" ON "rates" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Rate requests (RFQ)
CREATE TABLE IF NOT EXISTS "rate_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "request_no" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "mode" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "cargo" TEXT NOT NULL,
    "equipment" TEXT,
    "quantity" DOUBLE PRECISION,
    "weight_kg" DOUBLE PRECISION,
    "volume_cbm" DOUBLE PRECISION,
    "ready_on" DATE,
    "reply_by" DATE,
    "notes" TEXT,
    "inquiry_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rate_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rate_requests_status_check" CHECK ("status" IN ('OPEN', 'CLOSED')),
    CONSTRAINT "rate_requests_mode_check" CHECK ("mode" IN ('OCEAN', 'AIR', 'GROUND'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "rate_requests_tenant_no_idx" ON "rate_requests"("tenant_id", "request_no");
ALTER TABLE "rate_requests" DROP CONSTRAINT IF EXISTS "rate_requests_tenant_id_fkey";
ALTER TABLE "rate_requests" ADD CONSTRAINT "rate_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rate_requests" DROP CONSTRAINT IF EXISTS "rate_requests_inquiry_id_fkey";
ALTER TABLE "rate_requests" ADD CONSTRAINT "rate_requests_inquiry_id_fkey" FOREIGN KEY ("inquiry_id") REFERENCES "inquiries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rate_requests" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rate_requests_tenant_isolation" ON "rate_requests";
CREATE POLICY "rate_requests_tenant_isolation" ON "rate_requests" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "rate_requests" ADD COLUMN IF NOT EXISTS "office_id" UUID;
ALTER TABLE "rate_requests" ALTER COLUMN "office_id" SET DEFAULT (NULLIF(current_setting('app.office_id'::text, true), ''::text))::uuid;
CREATE INDEX IF NOT EXISTS "rate_requests_office_idx" ON "rate_requests"("office_id") WHERE "office_id" IS NOT NULL;
ALTER TABLE "rate_requests" DROP CONSTRAINT IF EXISTS "rate_requests_office_id_fkey";
ALTER TABLE "rate_requests" ADD CONSTRAINT "rate_requests_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DROP POLICY IF EXISTS "rate_requests_office_scope" ON "rate_requests";
CREATE POLICY "rate_requests_office_scope" ON "rate_requests" AS RESTRICTIVE FOR ALL
  USING (nullif(current_setting('app.office_id', true), '') IS NULL OR office_id = nullif(current_setting('app.office_id', true), '')::uuid)
  WITH CHECK (nullif(current_setting('app.office_id', true), '') IS NULL OR office_id = nullif(current_setting('app.office_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS "rate_request_recipients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "carrier_id" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "emailed_at" TIMESTAMPTZ(6),
    "reply_currency" TEXT,
    "reply_basis" TEXT,
    "reply_amount" INTEGER,
    "reply_charges" JSONB,
    "reply_transit_days" INTEGER,
    "reply_valid_to" DATE,
    "reply_notes" TEXT,
    "replied_at" TIMESTAMPTZ(6),
    "rate_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rate_request_recipients_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rate_request_recipients_status_check" CHECK ("status" IN ('PENDING', 'REPLIED', 'DECLINED'))
);
CREATE INDEX IF NOT EXISTS "rate_request_recipients_request_idx" ON "rate_request_recipients"("request_id");
ALTER TABLE "rate_request_recipients" DROP CONSTRAINT IF EXISTS "rate_request_recipients_tenant_id_fkey";
ALTER TABLE "rate_request_recipients" ADD CONSTRAINT "rate_request_recipients_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rate_request_recipients" DROP CONSTRAINT IF EXISTS "rate_request_recipients_request_id_fkey";
ALTER TABLE "rate_request_recipients" ADD CONSTRAINT "rate_request_recipients_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "rate_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rate_request_recipients" DROP CONSTRAINT IF EXISTS "rate_request_recipients_carrier_id_fkey";
ALTER TABLE "rate_request_recipients" ADD CONSTRAINT "rate_request_recipients_carrier_id_fkey" FOREIGN KEY ("carrier_id") REFERENCES "carriers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rate_request_recipients" DROP CONSTRAINT IF EXISTS "rate_request_recipients_rate_id_fkey";
ALTER TABLE "rate_request_recipients" ADD CONSTRAINT "rate_request_recipients_rate_id_fkey" FOREIGN KEY ("rate_id") REFERENCES "rates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rate_request_recipients" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rate_request_recipients_tenant_isolation" ON "rate_request_recipients";
CREATE POLICY "rate_request_recipients_tenant_isolation" ON "rate_request_recipients" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Customer portal
CREATE TABLE IF NOT EXISTS "portal_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "company" TEXT,
    "password_hash" TEXT,
    "status" TEXT NOT NULL DEFAULT 'invited',
    "sessions_valid_from" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "portal_users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "portal_users_status_check" CHECK ("status" IN ('invited', 'active', 'disabled')),
    CONSTRAINT "portal_users_email_lower_check" CHECK ("email" = lower("email"))
);
CREATE UNIQUE INDEX IF NOT EXISTS "portal_users_tenant_email_idx" ON "portal_users"("tenant_id", "email");
ALTER TABLE "portal_users" DROP CONSTRAINT IF EXISTS "portal_users_tenant_id_fkey";
ALTER TABLE "portal_users" ADD CONSTRAINT "portal_users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "portal_users" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "portal_users_tenant_isolation" ON "portal_users";
CREATE POLICY "portal_users_tenant_isolation" ON "portal_users" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Matching portal customers to their documents by email.
CREATE INDEX IF NOT EXISTS "quotes_customer_email_idx" ON "quotes"("tenant_id", "customer_email");
CREATE INDEX IF NOT EXISTS "freight_invoices_customer_email_idx" ON "freight_invoices"("tenant_id", "customer_email");

-- API keys
CREATE TABLE IF NOT EXISTS "api_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "created_by" UUID,
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "api_keys_key_hash_key" ON "api_keys"("key_hash");
CREATE INDEX IF NOT EXISTS "api_keys_tenant_idx" ON "api_keys"("tenant_id");
ALTER TABLE "api_keys" DROP CONSTRAINT IF EXISTS "api_keys_tenant_id_fkey";
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "api_keys" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "api_keys_tenant_isolation" ON "api_keys";
CREATE POLICY "api_keys_tenant_isolation" ON "api_keys" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Live tracking
CREATE TABLE IF NOT EXISTS "tracking_subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "number_type" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "scac" TEXT,
    "external_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "last_status" TEXT,
    "last_event_at" TIMESTAMPTZ(6),
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tracking_subscriptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tracking_subscriptions_type_check" CHECK ("number_type" IN ('CONTAINER', 'BOL', 'BOOKING')),
    CONSTRAINT "tracking_subscriptions_status_check" CHECK ("status" IN ('PENDING', 'ACTIVE', 'FAILED', 'STOPPED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "tracking_subscriptions_external_id_key" ON "tracking_subscriptions"("external_id");
CREATE INDEX IF NOT EXISTS "tracking_subscriptions_tenant_idx" ON "tracking_subscriptions"("tenant_id", "created_at");
CREATE INDEX IF NOT EXISTS "tracking_subscriptions_shipment_idx" ON "tracking_subscriptions"("shipment_id");
ALTER TABLE "tracking_subscriptions" DROP CONSTRAINT IF EXISTS "tracking_subscriptions_tenant_id_fkey";
ALTER TABLE "tracking_subscriptions" ADD CONSTRAINT "tracking_subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tracking_subscriptions" DROP CONSTRAINT IF EXISTS "tracking_subscriptions_shipment_id_fkey";
ALTER TABLE "tracking_subscriptions" ADD CONSTRAINT "tracking_subscriptions_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tracking_subscriptions" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tracking_subscriptions_tenant_isolation" ON "tracking_subscriptions";
CREATE POLICY "tracking_subscriptions_tenant_isolation" ON "tracking_subscriptions" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
