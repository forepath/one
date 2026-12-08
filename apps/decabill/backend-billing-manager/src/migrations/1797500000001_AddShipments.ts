import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Simple shipment tracking: shipments (one customer, one destination, carrier and tracking number) and the link from
 * accepted withdrawal requests to the shipment carrying them.
 */
export class AddShipments1797500000001 implements MigrationInterface {
  name = 'AddShipments1797500000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_shipments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "shipment_number" varchar(32) NOT NULL,
        "number_scope" varchar(64) NOT NULL DEFAULT '__shared__',
        "status" varchar(16) NOT NULL DEFAULT 'open',
        "user_id" uuid NOT NULL,
        "delivery_address" jsonb NOT NULL,
        "carrier" varchar(24) NULL,
        "carrier_name" varchar(120) NULL,
        "tracking_number" varchar(120) NULL,
        "tracking_url" varchar(500) NULL,
        "note" text NULL,
        "shipped_at" timestamp NULL,
        "delivered_at" timestamp NULL,
        "created_by_user_id" uuid NULL,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_shipments" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_shipments_status" CHECK ("status" IN ('open', 'shipped', 'delivered')),
        CONSTRAINT "CHK_billing_shipments_carrier" CHECK ("carrier" IS NULL OR "carrier" IN
          ('dhl', 'dpd', 'gls', 'ups', 'hermes', 'fedex', 'deutsche_post', 'other')),
        CONSTRAINT "CHK_billing_shipments_dispatched" CHECK ("status" = 'open' OR ("carrier" IS NOT NULL AND "shipped_at" IS NOT NULL))
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_shipments_number_scope_number"
        ON "billing_shipments" ("number_scope", "shipment_number")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_shipments_user" ON "billing_shipments" ("tenant_id", "user_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_shipments_status" ON "billing_shipments" ("tenant_id", "status")
    `);

    await queryRunner.query(
      `ALTER TABLE "billing_inventory_withdrawal_requests" ADD COLUMN IF NOT EXISTS "shipment_id" uuid NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_withdrawal_requests"
        ADD CONSTRAINT "fk_billing_inventory_withdrawal_requests_shipment"
        FOREIGN KEY ("shipment_id") REFERENCES "billing_shipments" ("id") ON DELETE SET NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_inventory_withdrawal_requests_shipment"
        ON "billing_inventory_withdrawal_requests" ("shipment_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_inventory_withdrawal_requests_shipment"`);
    await queryRunner.query(
      `ALTER TABLE "billing_inventory_withdrawal_requests" DROP CONSTRAINT IF EXISTS "fk_billing_inventory_withdrawal_requests_shipment"`,
    );
    await queryRunner.query(`ALTER TABLE "billing_inventory_withdrawal_requests" DROP COLUMN IF EXISTS "shipment_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_shipments"`);
  }
}
