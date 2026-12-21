import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Network Manager add-on: cached summary per service, firewall rules and network entries (addresses, routes,
 * forwarding, NAT) created through Decabill, and the change history of the commit-confirm changes.
 */
export class AddNetworkManagerAddon1799900200000 implements MigrationInterface {
  name = 'AddNetworkManagerAddon1799900200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_network_manager_summaries" (
        "item_id" uuid NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "tooling_installed" boolean NOT NULL DEFAULT false,
        "firewall_backend" character varying(16),
        "rule_count" integer NOT NULL DEFAULT 0,
        "interface_count" integer NOT NULL DEFAULT 0,
        "docker_detected" boolean NOT NULL DEFAULT false,
        "last_collected_at" TIMESTAMP NOT NULL,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_network_manager_summaries" PRIMARY KEY ("item_id"),
        CONSTRAINT "FK_billing_network_manager_summaries_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_network_manager_rules" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "item_id" uuid NOT NULL,
        "backend" character varying(16) NOT NULL,
        "spec" jsonb NOT NULL,
        "protected" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_network_manager_rules" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_network_manager_rules_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_network_manager_rules_item" ON "billing_network_manager_rules" ("item_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_network_manager_entries" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "item_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "spec" jsonb NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_network_manager_entries" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_network_manager_entries_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_network_manager_entries_item" ON "billing_network_manager_entries" ("item_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_network_manager_changes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "item_id" uuid NOT NULL,
        "kind" character varying(32) NOT NULL,
        "status" character varying(16) NOT NULL,
        "details" jsonb NOT NULL DEFAULT '{}',
        "actor_user_id" uuid,
        "as_admin" boolean NOT NULL DEFAULT false,
        "error" character varying(300),
        "confirmed_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_network_manager_changes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_network_manager_changes_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_network_manager_changes_item" ON "billing_network_manager_changes" ("item_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_network_manager_changes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_network_manager_entries"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_network_manager_rules"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_network_manager_summaries"`);
  }
}
