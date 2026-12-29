import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * DNS accounts of customers ("bring your own DNS"): encrypted credentials of a DNS provider account (never returned).
 * Domains may live in such an account instead of the operator's. Plans decide whether own domains of their services
 * may or must (`customer_dns_account_mode`, default `prohibited`). Records that could not be removed when a service
 * ended are retried from `billing_dns_record_cleanups`.
 */
export class AddCustomerDnsAccounts1799902900000 implements MigrationInterface {
  name = 'AddCustomerDnsAccounts1799902900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_customer_dns_accounts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "name" character varying(100) NOT NULL,
        "provider_type" character varying(64) NOT NULL,
        "credentials" text NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'unverified',
        "last_verified_at" TIMESTAMP WITH TIME ZONE,
        "last_verification_error" character varying(64),
        "is_active" boolean NOT NULL DEFAULT true,
        "created_by_user_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_customer_dns_accounts" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_customer_dns_accounts_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_customer_dns_accounts_user" ON "billing_customer_dns_accounts" ("tenant_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_customer_dns_accounts_name" ON "billing_customer_dns_accounts" ("tenant_id", "user_id", lower("name"))`,
    );
    await queryRunner.query(`ALTER TABLE "billing_dns_zones" ADD COLUMN IF NOT EXISTS "customer_dns_account_id" uuid`);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_billing_dns_zones_customer_dns_account') THEN
          ALTER TABLE "billing_dns_zones"
            ADD CONSTRAINT "FK_billing_dns_zones_customer_dns_account"
            FOREIGN KEY ("customer_dns_account_id") REFERENCES "billing_customer_dns_accounts"("id") ON DELETE RESTRICT;
        END IF;
      END $$
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_dns_zones_customer_dns_account" ON "billing_dns_zones" ("customer_dns_account_id") WHERE "customer_dns_account_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_service_plans" ADD COLUMN IF NOT EXISTS "customer_dns_account_mode" character varying(16) NOT NULL DEFAULT 'prohibited'`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dns_record_cleanups" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "zone_id" uuid NOT NULL,
        "record_id" character varying(128) NOT NULL,
        "record_type" character varying(16) NOT NULL,
        "name" character varying(253) NOT NULL,
        "attempts" integer NOT NULL DEFAULT 1,
        "next_attempt_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_dns_record_cleanups" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_dns_record_cleanups_zone" FOREIGN KEY ("zone_id") REFERENCES "billing_dns_zones"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_record_cleanups_record" ON "billing_dns_record_cleanups" ("zone_id", "record_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_dns_record_cleanups_due" ON "billing_dns_record_cleanups" ("tenant_id", "next_attempt_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dns_record_cleanups"`);
    await queryRunner.query(`ALTER TABLE "billing_service_plans" DROP COLUMN IF EXISTS "customer_dns_account_mode"`);
    // Without their account these domains could only be managed with the operator's credentials, which do not fit.
    await queryRunner.query(`DELETE FROM "billing_dns_zones" WHERE "customer_dns_account_id" IS NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "billing_dns_zones" DROP CONSTRAINT IF EXISTS "FK_billing_dns_zones_customer_dns_account"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_billing_dns_zones_customer_dns_account"`);
    await queryRunner.query(`ALTER TABLE "billing_dns_zones" DROP COLUMN IF EXISTS "customer_dns_account_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_customer_dns_accounts"`);
  }
}
