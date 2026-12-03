import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Multi-currency billing (foundation). Every new currency column defaults to EUR, so existing rows and EUR-only
 * installations keep their behaviour.
 *
 * - `billing_customer_profiles.billing_currency`: the customer's billing currency, stored on every profile (existing
 *   profiles: EUR, everything was EUR before; new profiles: the tenant default `BILLING_DEFAULT_CURRENCY` at creation).
 *   Nullable for safety only: NULL falls back to the tenant default.
 * - `billing_subscriptions.currency`: snapshot of the customer currency at order time; the subscription bills in it.
 * - `billing_open_positions.currency`: currency of the open position (the subscription currency).
 * - `billing_promotion_redemptions.currency`: currency a fixed-amount redemption was redeemed in.
 * - `billing_subscription_addons.currency`: currency of `unit_price_snapshot`.
 * - `billing_catalog_prices`: explicit per-currency prices of catalog items (plans, addons, meters and meter
 *   overrides, promotions). EUR stays the canonical price on the item itself and is never stored here; currencies
 *   without a row are derived from the EUR price at the ECB rate.
 */
export class AddMultiCurrency1795900000000 implements MigrationInterface {
  name = 'AddMultiCurrency1795900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_customer_profiles" ADD COLUMN IF NOT EXISTS "billing_currency" character varying(3) NULL`,
    );
    // Existing customers were billed in EUR: a later change of the tenant default must not move them.
    await queryRunner.query(
      `UPDATE "billing_customer_profiles" SET "billing_currency" = 'EUR' WHERE "billing_currency" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_subscriptions" ADD COLUMN IF NOT EXISTS "currency" character varying(3) NOT NULL DEFAULT 'EUR'`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_open_positions" ADD COLUMN IF NOT EXISTS "currency" character varying(3) NOT NULL DEFAULT 'EUR'`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_promotion_redemptions" ADD COLUMN IF NOT EXISTS "currency" character varying(3) NOT NULL DEFAULT 'EUR'`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_addons" ADD COLUMN IF NOT EXISTS "currency" character varying(3) NOT NULL DEFAULT 'EUR'`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_catalog_prices" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "target_type" character varying(32) NOT NULL,
        "target_id" uuid NOT NULL,
        "currency" character varying(3) NOT NULL,
        "amount" numeric(14,4) NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_catalog_prices" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
          ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion')),
        CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK ("currency" ~ '^[A-Z]{3}$' AND "currency" <> 'EUR'),
        CONSTRAINT "CHK_billing_catalog_prices_amount" CHECK ("amount" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_catalog_prices_target_currency" ON "billing_catalog_prices" ("target_type", "target_id", "currency")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_catalog_prices_tenant" ON "billing_catalog_prices" ("tenant_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_catalog_prices"`);
    await queryRunner.query(`ALTER TABLE "billing_subscription_addons" DROP COLUMN IF EXISTS "currency"`);
    await queryRunner.query(`ALTER TABLE "billing_promotion_redemptions" DROP COLUMN IF EXISTS "currency"`);
    await queryRunner.query(`ALTER TABLE "billing_open_positions" DROP COLUMN IF EXISTS "currency"`);
    await queryRunner.query(`ALTER TABLE "billing_subscriptions" DROP COLUMN IF EXISTS "currency"`);
    await queryRunner.query(`ALTER TABLE "billing_customer_profiles" DROP COLUMN IF EXISTS "billing_currency"`);
  }
}
