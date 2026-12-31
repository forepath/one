import { MigrationInterface, QueryRunner } from 'typeorm';

const PLAN_COLUMNS = [
  'setup_fee',
  'first_base_price',
  'base_currency_setup_fee',
  'base_currency_first_base_price',
  'customer_cloud_setup_fee',
  'customer_cloud_first_base_price',
  'customer_cloud_base_currency_setup_fee',
  'customer_cloud_base_currency_first_base_price',
];
const PRICE_TARGETS = [
  'service_plan',
  'addon',
  'meter',
  'service_plan_meter',
  'service_type_meter',
  'addon_meter',
  'promotion',
  'inventory_article',
  'shipping_rate',
  'shipping_zone',
  'project_hourly_rate',
  'project_travel_km',
  'project_travel_hour',
  'employee_hourly_rate',
  'service_plan_customer_cloud',
  'addon_customer_cloud',
  'service_plan_meter_customer_cloud',
  'service_type_meter_customer_cloud',
  'addon_meter_customer_cloud',
];
/** Explicit setup fees and first rates per currency. */
const START_RATE_TARGETS = [
  'service_plan_setup',
  'service_plan_first',
  'addon_setup',
  'addon_first',
  'service_plan_setup_customer_cloud',
  'service_plan_first_customer_cloud',
  'addon_setup_customer_cloud',
  'addon_first_customer_cloud',
];
const list = (values: string[]) => values.map((value) => `'${value}'`).join(', ');

async function setPriceTargets(queryRunner: QueryRunner, targets: string[]): Promise<void> {
  await queryRunner.query(
    `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
  );
  await queryRunner.query(
    `ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type"
      CHECK ("target_type" IN (${list(targets)}))`,
  );
}

/**
 * Setup fee and first rate of plans and add-ons next to their price, which becomes the renewal rate. Existing plans and
 * subscriptions get neither (all columns stay null), so their prices do not change.
 */
export class AddSetupAndFirstRates1799903200000 implements MigrationInterface {
  name = 'AddSetupAndFirstRates1799903200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['billing_service_plans', 'billing_addons']) {
      for (const column of PLAN_COLUMNS) {
        await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${column}" numeric(12,4)`);
      }
    }

    // Fixed at order time, in the subscription currency.
    await queryRunner.query(`
      ALTER TABLE "billing_subscriptions"
        ADD COLUMN IF NOT EXISTS "setup_fee_net" numeric(12,4),
        ADD COLUMN IF NOT EXISTS "first_period_net" numeric(12,4)
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_subscription_addons"
        ADD COLUMN IF NOT EXISTS "setup_fee_snapshot" numeric(12,4),
        ADD COLUMN IF NOT EXISTS "first_unit_price_snapshot" numeric(12,4)
    `);
    // The customer cloud meter targets have 33 characters and never fitted into the 32 of the column.
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" ALTER COLUMN "target_type" TYPE character varying(48)`,
    );
    await setPriceTargets(queryRunner, [...PRICE_TARGETS, ...START_RATE_TARGETS]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "billing_catalog_prices" WHERE "target_type" IN (${list(START_RATE_TARGETS)})`,
    );
    await setPriceTargets(queryRunner, PRICE_TARGETS);
    await queryRunner.query(`
      ALTER TABLE "billing_subscription_addons"
        DROP COLUMN IF EXISTS "first_unit_price_snapshot",
        DROP COLUMN IF EXISTS "setup_fee_snapshot"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_subscriptions"
        DROP COLUMN IF EXISTS "first_period_net",
        DROP COLUMN IF EXISTS "setup_fee_net"
    `);

    for (const table of ['billing_addons', 'billing_service_plans']) {
      for (const column of PLAN_COLUMNS) {
        await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "${column}"`);
      }
    }
  }
}
