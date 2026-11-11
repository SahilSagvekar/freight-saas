-- Warehouse receipts: cargo received at the warehouse before it travels, and consolidation of several receipts into one shipment.
-- A receipt's packages are copied onto the shipment when it is added, tagged with the receipt so they can be taken off again.

CREATE TABLE "warehouse_receipts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "receipt_no" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ON_HAND',
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "received_by" TEXT,
    "shipper" JSONB NOT NULL,
    "consignee" JSONB,
    "delivered_by" TEXT,
    "inbound_tracking" TEXT,
    "location" TEXT,
    "destination" TEXT,
    "packages" JSONB NOT NULL,
    "notes" TEXT,
    "shipment_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_receipts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "warehouse_receipts_status_check" CHECK ("status" IN ('ON_HAND', 'ASSIGNED', 'RELEASED', 'VOID'))
);

CREATE UNIQUE INDEX "warehouse_receipts_tenant_no_idx" ON "warehouse_receipts"("tenant_id", "receipt_no");
CREATE INDEX "warehouse_receipts_tenant_status_idx" ON "warehouse_receipts"("tenant_id", "status", "received_at");
CREATE INDEX "warehouse_receipts_shipment_idx" ON "warehouse_receipts"("shipment_id");

ALTER TABLE "warehouse_receipts" ADD CONSTRAINT "warehouse_receipts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "warehouse_receipts" ADD CONSTRAINT "warehouse_receipts_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "warehouse_receipts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "warehouse_receipts_tenant_isolation" ON "warehouse_receipts" AS PERMISSIVE FOR ALL USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "shipment_packages" ADD COLUMN "warehouse_receipt_id" UUID;
ALTER TABLE "shipment_packages" ADD CONSTRAINT "shipment_packages_receipt_fkey" FOREIGN KEY ("warehouse_receipt_id") REFERENCES "warehouse_receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "shipment_packages_receipt_idx" ON "shipment_packages"("warehouse_receipt_id") WHERE "warehouse_receipt_id" IS NOT NULL;
