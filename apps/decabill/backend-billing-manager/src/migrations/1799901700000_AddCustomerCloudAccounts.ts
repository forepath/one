import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Customer cloud accounts ("bring your own cloud"): customers store credentials of their own cloud provider accounts
 * (encrypted JSON, AES-256-GCM; never returned) and assign them to service types. Plans decide whether services may or
 * must run in such an account (`customer_cloud_account_mode`, default `prohibited` for every existing plan) and which
 * price set applies (`customer_cloud_pricing_mode`, default `standard`). Subscriptions freeze the price variant,
 * subscription items the account they run in. Offer plan lines can mark customer cloud and recommend an account.
 */
export class AddCustomerCloudAccounts1799901700000 implements MigrationInterface {
  name = 'AddCustomerCloudAccounts1799901700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_customer_cloud_accounts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "name" character varying(100) NOT NULL,
        "provider_id" character varying(64) NOT NULL,
        "credentials" text NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'unverified',
        "last_verified_at" TIMESTAMP WITH TIME ZONE,
        "last_verification_error" character varying(64),
        "is_active" boolean NOT NULL DEFAULT true,
        "created_by_user_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_customer_cloud_accounts" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_customer_cloud_accounts_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_customer_cloud_accounts_user" ON "billing_customer_cloud_accounts" ("tenant_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_customer_cloud_accounts_name" ON "billing_customer_cloud_accounts" ("tenant_id", "user_id", lower("name"))`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_customer_cloud_account_service_types" (
        "account_id" uuid NOT NULL,
        "service_type_id" uuid NOT NULL,
        CONSTRAINT "PK_billing_customer_cloud_account_service_types" PRIMARY KEY ("account_id", "service_type_id"),
        CONSTRAINT "FK_billing_cc_account_service_types_account" FOREIGN KEY ("account_id") REFERENCES "billing_customer_cloud_accounts"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_cc_account_service_types_type" FOREIGN KEY ("service_type_id") REFERENCES "billing_service_types"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_cc_account_service_types_type" ON "billing_customer_cloud_account_service_types" ("service_type_id")`,
    );

    await queryRunner.query(`
      ALTER TABLE "billing_service_plans"
        ADD COLUMN IF NOT EXISTS "customer_cloud_account_mode" character varying(16) NOT NULL DEFAULT 'prohibited',
        ADD COLUMN IF NOT EXISTS "customer_cloud_pricing_mode" character varying(16) NOT NULL DEFAULT 'standard',
        ADD COLUMN IF NOT EXISTS "customer_cloud_base_price" numeric(12,4),
        ADD COLUMN IF NOT EXISTS "customer_cloud_margin_percent" numeric(8,4),
        ADD COLUMN IF NOT EXISTS "customer_cloud_margin_fixed" numeric(12,4),
        ADD COLUMN IF NOT EXISTS "customer_cloud_base_currency_base_price" numeric(12,4),
        ADD COLUMN IF NOT EXISTS "customer_cloud_base_currency_margin_fixed" numeric(12,4)
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_addons"
        ADD COLUMN IF NOT EXISTS "customer_cloud_pricing_mode" character varying(16) NOT NULL DEFAULT 'standard',
        ADD COLUMN IF NOT EXISTS "customer_cloud_base_price" numeric(12,4),
        ADD COLUMN IF NOT EXISTS "customer_cloud_base_currency_base_price" numeric(12,4)
    `);

    for (const table of ['billing_service_plan_meters', 'billing_service_type_meters', 'billing_addon_meters']) {
      await queryRunner.query(`
        ALTER TABLE "${table}"
          ADD COLUMN IF NOT EXISTS "customer_cloud_unit_price_net" numeric(12,4),
          ADD COLUMN IF NOT EXISTS "customer_cloud_included_usage" numeric(18,6)
      `);
    }

    await queryRunner.query(
      `ALTER TABLE "billing_subscriptions" ADD COLUMN IF NOT EXISTS "price_variant" character varying(16) NOT NULL DEFAULT 'standard'`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_subscription_items"
        ADD COLUMN IF NOT EXISTS "customer_cloud_account_id" uuid,
        ADD COLUMN IF NOT EXISTS "left_in_customer_cloud_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "customer_cloud_teardown_attempts" integer NOT NULL DEFAULT 0
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_billing_subscription_items_customer_cloud_account') THEN
          ALTER TABLE "billing_subscription_items"
            ADD CONSTRAINT "FK_billing_subscription_items_customer_cloud_account"
            FOREIGN KEY ("customer_cloud_account_id") REFERENCES "billing_customer_cloud_accounts"("id") ON DELETE RESTRICT;
        END IF;
      END $$
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_subscription_items_customer_cloud_account" ON "billing_subscription_items" ("customer_cloud_account_id") WHERE "customer_cloud_account_id" IS NOT NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_offer_line_items"
        ADD COLUMN IF NOT EXISTS "customer_cloud" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "recommended_cloud_account_id" uuid
    `);

    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article', 'shipping_rate', 'shipping_zone', 'project_hourly_rate', 'project_travel_km',
         'project_travel_hour', 'employee_hourly_rate',
         'service_plan_customer_cloud', 'addon_customer_cloud', 'service_plan_meter_customer_cloud',
         'service_type_meter_customer_cloud', 'addon_meter_customer_cloud'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "billing_catalog_prices" WHERE "target_type" LIKE '%_customer_cloud'`);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article', 'shipping_rate', 'shipping_zone', 'project_hourly_rate', 'project_travel_km',
         'project_travel_hour', 'employee_hourly_rate'))
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_offer_line_items"
        DROP COLUMN IF EXISTS "recommended_cloud_account_id",
        DROP COLUMN IF EXISTS "customer_cloud"
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_billing_subscription_items_customer_cloud_account"`);
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_items" DROP CONSTRAINT IF EXISTS "FK_billing_subscription_items_customer_cloud_account"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_subscription_items"
        DROP COLUMN IF EXISTS "customer_cloud_teardown_attempts",
        DROP COLUMN IF EXISTS "left_in_customer_cloud_at",
        DROP COLUMN IF EXISTS "customer_cloud_account_id"
    `);
    await queryRunner.query(`ALTER TABLE "billing_subscriptions" DROP COLUMN IF EXISTS "price_variant"`);

    for (const table of ['billing_service_plan_meters', 'billing_service_type_meters', 'billing_addon_meters']) {
      await queryRunner.query(`
        ALTER TABLE "${table}"
          DROP COLUMN IF EXISTS "customer_cloud_included_usage",
          DROP COLUMN IF EXISTS "customer_cloud_unit_price_net"
      `);
    }

    await queryRunner.query(`
      ALTER TABLE "billing_addons"
        DROP COLUMN IF EXISTS "customer_cloud_base_currency_base_price",
        DROP COLUMN IF EXISTS "customer_cloud_base_price",
        DROP COLUMN IF EXISTS "customer_cloud_pricing_mode"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_service_plans"
        DROP COLUMN IF EXISTS "customer_cloud_base_currency_margin_fixed",
        DROP COLUMN IF EXISTS "customer_cloud_base_currency_base_price",
        DROP COLUMN IF EXISTS "customer_cloud_margin_fixed",
        DROP COLUMN IF EXISTS "customer_cloud_margin_percent",
        DROP COLUMN IF EXISTS "customer_cloud_base_price",
        DROP COLUMN IF EXISTS "customer_cloud_pricing_mode",
        DROP COLUMN IF EXISTS "customer_cloud_account_mode"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_customer_cloud_account_service_types"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_customer_cloud_accounts"`);
  }
}
