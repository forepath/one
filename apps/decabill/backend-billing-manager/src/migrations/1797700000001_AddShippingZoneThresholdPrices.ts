import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Fixed free-shipping thresholds per currency: `billing_catalog_prices` target `shipping_zone` (the zone's currency is
 * the base, EUR allowed when the zone uses another currency; other currencies without one use the ECB rate).
 */
export class AddShippingZoneThresholdPrices1797700000001 implements MigrationInterface {
  name = 'AddShippingZoneThresholdPrices1797700000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article', 'shipping_rate', 'shipping_zone'))
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_currency"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK (
        "currency" ~ '^[A-Z]{3}$'
        AND ("currency" <> 'EUR' OR "target_type" IN ('inventory_article', 'shipping_rate', 'shipping_zone'))
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "billing_catalog_prices" WHERE "target_type" = 'shipping_zone'`);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_currency"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK (
        "currency" ~ '^[A-Z]{3}$' AND ("currency" <> 'EUR' OR "target_type" IN ('inventory_article', 'shipping_rate'))
      )
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article', 'shipping_rate'))
    `);
  }
}
