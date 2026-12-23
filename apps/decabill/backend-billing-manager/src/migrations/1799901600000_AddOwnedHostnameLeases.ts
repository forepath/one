import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Hostname leases of add-on modules: besides its own hostname (one primary row per service), a service may hold
 * labels of the hostname zone leased by a module (e.g. random web addresses of Application Store installations).
 * Leased rows carry their owner and the zone / provider record of their A record; the existing global uniqueness of
 * `hostname` keeps every label of the zone unique, whoever holds it.
 */
export class AddOwnedHostnameLeases1799901600000 implements MigrationInterface {
  name = 'AddOwnedHostnameLeases1799901600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_reserved_hostnames"
        ADD COLUMN IF NOT EXISTS "owner_module" character varying(64),
        ADD COLUMN IF NOT EXISTS "owner_ref" character varying(128),
        ADD COLUMN IF NOT EXISTS "dns_zone_id" uuid,
        ADD COLUMN IF NOT EXISTS "dns_record_ref" character varying(255)
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_reserved_hostnames" DROP CONSTRAINT IF EXISTS "UQ_billing_reserved_hostnames_subscription_item_id"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_reserved_hostnames_primary_item" ON "billing_reserved_hostnames" ("subscription_item_id") WHERE "owner_module" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_reserved_hostnames_owner" ON "billing_reserved_hostnames" ("subscription_item_id", "owner_module", "owner_ref")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "billing_reserved_hostnames" WHERE "owner_module" IS NOT NULL`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_reserved_hostnames_owner"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_billing_reserved_hostnames_primary_item"`);
    await queryRunner.query(
      `ALTER TABLE "billing_reserved_hostnames" ADD CONSTRAINT "UQ_billing_reserved_hostnames_subscription_item_id" UNIQUE ("subscription_item_id")`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_reserved_hostnames"
        DROP COLUMN IF EXISTS "dns_record_ref",
        DROP COLUMN IF EXISTS "dns_zone_id",
        DROP COLUMN IF EXISTS "owner_ref",
        DROP COLUMN IF EXISTS "owner_module"
    `);
  }
}
