import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Interconnect host state per service (tooling, public key, WireGuard availability, FRR, detected private networks for
 * the underlay choice, hash of the last applied host bundle) and link bookkeeping: transport / underlay pinned by the
 * customer, pre-shared key generations (desired and applied per end; the keys themselves are never stored).
 */
export class AddInterconnectSummaries1799901000000 implements MigrationInterface {
  name = 'AddInterconnectSummaries1799901000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_summaries" (
        "item_id" uuid NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "tooling_installed" boolean NOT NULL DEFAULT false,
        "public_key" character varying(44),
        "wireguard_available" boolean NOT NULL DEFAULT true,
        "frr_installed" boolean NOT NULL DEFAULT false,
        "frr_foreign" boolean NOT NULL DEFAULT false,
        "docker_detected" boolean NOT NULL DEFAULT false,
        "firewall_backend" character varying(16),
        "public_ipv4" character varying(15),
        "public_ipv6" character varying(39),
        "private_networks" jsonb NOT NULL DEFAULT '[]',
        "applied_hash" character(64),
        "last_collected_at" TIMESTAMP,
        "last_reconciled_at" TIMESTAMP,
        "error" character varying(300),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_summaries" PRIMARY KEY ("item_id"),
        CONSTRAINT "FK_billing_interconnect_summaries_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_summaries_subscription" ON "billing_interconnect_summaries" ("tenant_id", "subscription_id")`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_interconnect_links"
        ADD COLUMN IF NOT EXISTS "transport_pinned" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "underlay_pinned" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "psk_generation" integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "psk_applied_a" integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "psk_applied_b" integer NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_interconnect_links"
        DROP COLUMN IF EXISTS "psk_applied_b",
        DROP COLUMN IF EXISTS "psk_applied_a",
        DROP COLUMN IF EXISTS "psk_generation",
        DROP COLUMN IF EXISTS "underlay_pinned",
        DROP COLUMN IF EXISTS "transport_pinned"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_summaries"`);
  }
}
