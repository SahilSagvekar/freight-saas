-- Gateway-neutral billing, the founding offer, and the single freight plan.
--
-- provider / customer / subscription ids replace the Stripe-specific columns for the SUBSCRIPTION relationship
-- (stripe_customer_id / stripe_subscription_id stay in the table, unused, so this migration is safe to roll back
-- from; stripe_account_id is Stripe Connect for ticket payments and is untouched).
--
-- Every step is safe to run twice, so a half-finished earlier attempt can simply be run again.

ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "offer" TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "billing_provider" TEXT;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "provider_customer_id" TEXT;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "provider_subscription_id" TEXT;

ALTER TABLE "tenants" DROP CONSTRAINT IF EXISTS "tenants_offer_check";
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_offer_check" CHECK ("offer" IN ('founding', 'standard'));

-- Carry over anyone already linked to Stripe (and not yet linked to a provider).
UPDATE "tenants"
SET "billing_provider" = 'stripe',
    "provider_customer_id" = "stripe_customer_id",
    "provider_subscription_id" = "stripe_subscription_id"
WHERE "stripe_customer_id" IS NOT NULL AND "billing_provider" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "tenants_provider_customer_key" ON "tenants" ("billing_provider", "provider_customer_id") WHERE "provider_customer_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "tenants_offer_idx" ON "tenants" ("offer") WHERE "offer" = 'founding';

-- One plan now. The old "starter" / "operator" ids all mean "freight".
UPDATE "tenants" SET "plan" = 'freight' WHERE "plan" <> 'freight';
ALTER TABLE "tenants" ALTER COLUMN "plan" SET DEFAULT 'freight';