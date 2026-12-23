import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * DNS Manager owned records: DNS records another add-on (e.g. the Application Store) created inside a grant through
 * the internal module API. The record stays at the provider; the row marks it read-only in the DNS Manager. Rows go
 * with their grant. No record contents or provider credentials are stored.
 */
export class AddDnsOwnedRecords1799901400000 implements MigrationInterface {
  name = 'AddDnsOwnedRecords1799901400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dns_owned_records" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "item_id" uuid NOT NULL,
        "grant_id" uuid NOT NULL,
        "record_id" character varying(128) NOT NULL,
        "record_type" character varying(16) NOT NULL,
        "name" character varying(253) NOT NULL,
        "owner_module" character varying(64) NOT NULL,
        "owner_ref" character varying(128) NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_dns_owned_records" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_dns_owned_records_grant" FOREIGN KEY ("grant_id")
          REFERENCES "billing_dns_zone_grants" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_owned_records_grant_record" ON "billing_dns_owned_records" ("grant_id", "record_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_dns_owned_records_owner" ON "billing_dns_owned_records" ("subscription_id", "owner_module")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dns_owned_records"`);
  }
}
