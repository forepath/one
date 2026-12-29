import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Domains of customers independent of a service: who added a zone (customers delete only their own), when it was first
 * delegated (never delegated, unassigned domains are removed automatically) and when the removal was announced. A
 * whole zone may be granted to several services; subdomain labels stay unique per zone.
 */
export class AddDnsCustomerDomains1799902800000 implements MigrationInterface {
  name = 'AddDnsCustomerDomains1799902800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_dns_zones"
        ADD COLUMN IF NOT EXISTS "created_by" character varying(16) NOT NULL DEFAULT 'admin',
        ADD COLUMN IF NOT EXISTS "activated_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "expiry_warned_at" TIMESTAMP WITH TIME ZONE
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_dns_zones" DROP CONSTRAINT IF EXISTS "CHK_billing_dns_zones_created_by"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_dns_zones"
        ADD CONSTRAINT "CHK_billing_dns_zones_created_by" CHECK ("created_by" IN ('admin', 'customer'))
    `);
    // Self-service domains, known from their assignment. Domains without any stay with the staff: who added them is
    // unknown, and a wrong guess could remove a domain an admin set up.
    await queryRunner.query(`
      UPDATE "billing_dns_zones" zone SET "created_by" = 'customer'
      WHERE zone."kind" = 'customer' AND zone."owner_user_id" IS NOT NULL AND zone."created_at_provider" = true
        AND EXISTS (
          SELECT 1 FROM "billing_dns_zone_grants" zone_grant
          WHERE zone_grant."zone_id" = zone."id" AND zone_grant."origin" = 'customer'
        )
    `);
    await queryRunner.query(`
      UPDATE "billing_dns_zones" SET "activated_at" = COALESCE("last_verified_at", now())
      WHERE "status" = 'active' AND "activated_at" IS NULL
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_billing_dns_zone_grants_zone_label"`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_zone_grants_subdomain"
        ON "billing_dns_zone_grants" ("zone_id", "label") WHERE "scope" = 'subdomain'
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_zone_grants_zone_subscription"
        ON "billing_dns_zone_grants" ("zone_id", "subscription_id") WHERE "scope" = 'zone'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_billing_dns_zone_grants_zone_subscription"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_billing_dns_zone_grants_subdomain"`);
    // One service per zone again: the oldest assignment stays.
    await queryRunner.query(`
      DELETE FROM "billing_dns_zone_grants" newer USING "billing_dns_zone_grants" older
      WHERE newer."scope" = 'zone' AND older."scope" = 'zone' AND newer."zone_id" = older."zone_id"
        AND (newer."created_at", newer."id") > (older."created_at", older."id")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_zone_grants_zone_label"
        ON "billing_dns_zone_grants" ("zone_id", "label")
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_dns_zones" DROP CONSTRAINT IF EXISTS "CHK_billing_dns_zones_created_by"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_dns_zones"
        DROP COLUMN IF EXISTS "expiry_warned_at",
        DROP COLUMN IF EXISTS "activated_at",
        DROP COLUMN IF EXISTS "created_by"
    `);
  }
}
