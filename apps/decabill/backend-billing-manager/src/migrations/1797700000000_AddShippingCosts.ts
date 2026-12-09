import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Shipping costs: destination zones (countries, currency, free-shipping threshold) with weight brackets, explicit
 * currency prices of the brackets (`billing_catalog_prices` target `shipping_rate`), a kind marker on invoice lines
 * (`shipping`), the shipping charge frozen on article orders, and the actual carrier cost of a shipment (controlling).
 */
export class AddShippingCosts1797700000000 implements MigrationInterface {
  name = 'AddShippingCosts1797700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_shipping_zones" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "name" varchar(120) NOT NULL,
        "countries" varchar(2)[] NOT NULL DEFAULT '{}',
        "currency" varchar(3) NOT NULL DEFAULT 'EUR',
        "free_from_net" numeric(12,4) NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "position" integer NOT NULL DEFAULT 0,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_shipping_zones" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_shipping_zones_free_from" CHECK ("free_from_net" IS NULL OR "free_from_net" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_shipping_zones_tenant" ON "billing_shipping_zones" ("tenant_id", "position")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_shipping_rates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "zone_id" uuid NOT NULL,
        "max_weight_kg" numeric(10,3) NULL,
        "price_net" numeric(12,4) NOT NULL,
        CONSTRAINT "pk_billing_shipping_rates" PRIMARY KEY ("id"),
        CONSTRAINT "fk_billing_shipping_rates_zone" FOREIGN KEY ("zone_id")
          REFERENCES "billing_shipping_zones" ("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_billing_shipping_rates_values" CHECK (
          "price_net" >= 0 AND ("max_weight_kg" IS NULL OR "max_weight_kg" > 0)
        )
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_shipping_rates_zone" ON "billing_shipping_rates" ("zone_id")`,
    );

    // Cost center ledger bookings of carrier costs reference their shipment revision only (no foreign key).
    // Shipping rates carry explicit currency prices (EUR included when the zone uses another currency).
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article', 'shipping_rate'))
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_currency"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK (
        "currency" ~ '^[A-Z]{3}$' AND ("currency" <> 'EUR' OR "target_type" IN ('inventory_article', 'shipping_rate'))
      )
    `);

    // `shipping` marks the shipping charge (own revenue account, crediting on withdrawal); NULL = regular line.
    await queryRunner.query(
      `ALTER TABLE "billing_invoice_line_items" ADD COLUMN IF NOT EXISTS "line_kind" varchar(32) NULL`,
    );
    // Shipping charge of an article order, frozen when it is placed (net, order currency); NULL = none.
    await queryRunner.query(
      `ALTER TABLE "billing_article_orders" ADD COLUMN IF NOT EXISTS "shipping_net" numeric(12,4) NULL`,
    );
    // What the carrier charged for a shipment (net), booked as an expense in cost accounting.
    await queryRunner.query(`
      ALTER TABLE "billing_shipments"
        ADD COLUMN IF NOT EXISTS "carrier_cost_net" numeric(12,4) NULL,
        ADD COLUMN IF NOT EXISTS "carrier_cost_currency" varchar(3) NULL,
        ADD COLUMN IF NOT EXISTS "carrier_cost_center_id" uuid NULL,
        ADD COLUMN IF NOT EXISTS "carrier_cost_revision" integer NOT NULL DEFAULT 0
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_shipments" DROP CONSTRAINT IF EXISTS "CHK_billing_shipments_carrier_cost"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_shipments" ADD CONSTRAINT "CHK_billing_shipments_carrier_cost" CHECK (
        ("carrier_cost_net" IS NULL AND "carrier_cost_currency" IS NULL)
        OR ("carrier_cost_net" >= 0 AND "carrier_cost_currency" ~ '^[A-Z]{3}$')
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_shipments" DROP CONSTRAINT IF EXISTS "CHK_billing_shipments_carrier_cost"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_shipments"
        DROP COLUMN IF EXISTS "carrier_cost_revision",
        DROP COLUMN IF EXISTS "carrier_cost_center_id",
        DROP COLUMN IF EXISTS "carrier_cost_currency",
        DROP COLUMN IF EXISTS "carrier_cost_net"
    `);
    await queryRunner.query(`ALTER TABLE "billing_article_orders" DROP COLUMN IF EXISTS "shipping_net"`);
    // Issued shipping lines stay on their invoices as regular lines.
    await queryRunner.query(`ALTER TABLE "billing_invoice_line_items" DROP COLUMN IF EXISTS "line_kind"`);
    await queryRunner.query(`DELETE FROM "billing_catalog_prices" WHERE "target_type" = 'shipping_rate'`);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_currency"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK (
        "currency" ~ '^[A-Z]{3}$' AND ("currency" <> 'EUR' OR "target_type" = 'inventory_article')
      )
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article'))
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_shipping_rates"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_shipping_zones"`);
  }
}
