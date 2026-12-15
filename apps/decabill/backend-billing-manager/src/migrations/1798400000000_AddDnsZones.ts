import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * DNS providers and the DNS Manager add-on: zones (platform / customer, referenced at a DNS provider), zone grants
 * of services (whole zone or subdomain, read / write), platform zones offered per plan, and the zone + record of the
 * generated service hostname on subscription items.
 */
export class AddDnsZones1798400000000 implements MigrationInterface {
  name = 'AddDnsZones1798400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dns_zones" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "name" character varying(253) NOT NULL,
        "kind" character varying(16) NOT NULL,
        "provider_type" character varying(64) NOT NULL,
        "provider_zone_ref" character varying(255) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'active',
        "nameservers" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "is_service_hostname_zone" boolean NOT NULL DEFAULT false,
        "allow_customer_subdomains" boolean NOT NULL DEFAULT false,
        "owner_user_id" uuid,
        "created_at_provider" boolean NOT NULL DEFAULT false,
        "description" text,
        "last_verified_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_dns_zones" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_dns_zones_kind" CHECK ("kind" IN ('platform', 'customer')),
        CONSTRAINT "CHK_billing_dns_zones_status" CHECK ("status" IN ('pending', 'active', 'error')),
        CONSTRAINT "CHK_billing_dns_zones_customer_flags" CHECK (
          "kind" = 'platform' OR ("is_service_hostname_zone" = false AND "allow_customer_subdomains" = false)
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_zones_tenant_name" ON "billing_dns_zones" ("tenant_id", "name")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_zones_tenant_hostname_zone"
        ON "billing_dns_zones" ("tenant_id") WHERE "is_service_hostname_zone" = true
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_dns_zones_owner" ON "billing_dns_zones" ("owner_user_id")
        WHERE "owner_user_id" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dns_zone_grants" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "zone_id" uuid NOT NULL,
        "scope" character varying(16) NOT NULL,
        "label" character varying(63) NOT NULL,
        "access" character varying(8) NOT NULL DEFAULT 'write',
        "origin" character varying(16) NOT NULL DEFAULT 'admin',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_dns_zone_grants" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_dns_zone_grants_scope" CHECK ("scope" IN ('zone', 'subdomain')),
        CONSTRAINT "CHK_billing_dns_zone_grants_access" CHECK ("access" IN ('read', 'write')),
        CONSTRAINT "FK_billing_dns_zone_grants_subscription" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_dns_zone_grants_zone" FOREIGN KEY ("zone_id")
          REFERENCES "billing_dns_zones"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_zone_grants_zone_label"
        ON "billing_dns_zone_grants" ("zone_id", "label")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_dns_zone_grants_subscription"
        ON "billing_dns_zone_grants" ("subscription_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_service_plan_dns_zones" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "plan_id" uuid NOT NULL,
        "zone_id" uuid NOT NULL,
        "label_mode" character varying(32) NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_service_plan_dns_zones" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_service_plan_dns_zones_label_mode"
          CHECK ("label_mode" IN ('generated', 'custom', 'custom_or_generated')),
        CONSTRAINT "FK_billing_service_plan_dns_zones_plan" FOREIGN KEY ("plan_id")
          REFERENCES "billing_service_plans"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_service_plan_dns_zones_zone" FOREIGN KEY ("zone_id")
          REFERENCES "billing_dns_zones"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_service_plan_dns_zones_plan_zone"
        ON "billing_service_plan_dns_zones" ("plan_id", "zone_id")
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_subscription_items"
        ADD COLUMN IF NOT EXISTS "dns_zone_id" uuid,
        ADD COLUMN IF NOT EXISTS "dns_record_ref" character varying(255)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_subscription_items" DROP COLUMN IF EXISTS "dns_record_ref", DROP COLUMN IF EXISTS "dns_zone_id"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_service_plan_dns_zones"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dns_zone_grants"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dns_zones"`);
  }
}
