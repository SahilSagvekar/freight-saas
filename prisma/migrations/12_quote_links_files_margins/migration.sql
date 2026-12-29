-- Quote links, email intake, margin rules and shipment files. Only adds columns and tables, so the previous
-- release keeps working on this schema. Safe to run again after a failed attempt.
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "sent_at" TIMESTAMPTZ(6);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "viewed_at" TIMESTAMPTZ(6);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "answered_at" TIMESTAMPTZ(6);
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "answered_by" TEXT;
ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "decline_reason" TEXT;

ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "source_text" TEXT;
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "volume_cbm" DOUBLE PRECISION;
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "containers" INTEGER;
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "pallets" INTEGER;
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "equipment" TEXT;

CREATE TABLE IF NOT EXISTS "margin_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "customer" TEXT,
    "mode" TEXT,
    "origin" TEXT,
    "destination" TEXT,
    "equipment" TEXT,
    "carrier_id" UUID,
    "markup_bp" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "margin_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "margin_rules_markup_check" CHECK ("markup_bp" >= 0 AND "markup_bp" <= 100000)
);
CREATE INDEX IF NOT EXISTS "margin_rules_tenant_idx" ON "margin_rules"("tenant_id", "active");
ALTER TABLE "margin_rules" DROP CONSTRAINT IF EXISTS "margin_rules_tenant_id_fkey";
ALTER TABLE "margin_rules" ADD CONSTRAINT "margin_rules_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "margin_rules" DROP CONSTRAINT IF EXISTS "margin_rules_carrier_id_fkey";
ALTER TABLE "margin_rules" ADD CONSTRAINT "margin_rules_carrier_id_fkey" FOREIGN KEY ("carrier_id") REFERENCES "carriers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "margin_rules" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "margin_rules_tenant_isolation" ON "margin_rules";
CREATE POLICY "margin_rules_tenant_isolation" ON "margin_rules" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS "shipment_files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "uploaded_by" UUID,
    "uploaded_by_email" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipment_files_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "shipment_files_storage_key" ON "shipment_files"("storage_key");
CREATE INDEX IF NOT EXISTS "shipment_files_shipment_idx" ON "shipment_files"("shipment_id", "created_at");
ALTER TABLE "shipment_files" DROP CONSTRAINT IF EXISTS "shipment_files_tenant_id_fkey";
ALTER TABLE "shipment_files" ADD CONSTRAINT "shipment_files_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "shipment_files" DROP CONSTRAINT IF EXISTS "shipment_files_shipment_id_fkey";
ALTER TABLE "shipment_files" ADD CONSTRAINT "shipment_files_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "shipment_files" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipment_files_tenant_isolation" ON "shipment_files";
CREATE POLICY "shipment_files_tenant_isolation" ON "shipment_files" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
-- A file is visible exactly when its shipment is: the shipments policies (tenant and office) apply inside this subquery.
DROP POLICY IF EXISTS "shipment_files_shipment_scope" ON "shipment_files";
CREATE POLICY "shipment_files_shipment_scope" ON "shipment_files" AS RESTRICTIVE FOR ALL
  USING (EXISTS (SELECT 1 FROM "shipments" s WHERE s.id = shipment_id))
  WITH CHECK (EXISTS (SELECT 1 FROM "shipments" s WHERE s.id = shipment_id));
