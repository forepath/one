import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Antivirus add-on: cached status per service (signatures, scanner, last scan) and the scan history with findings
 * (paths visible to the service owner and admins only).
 */
export class AddAntivirusAddon1799900000000 implements MigrationInterface {
  name = 'AddAntivirusAddon1799900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_antivirus_summaries" (
        "item_id" uuid NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "installed" boolean NOT NULL DEFAULT false,
        "engine_version" character varying(64),
        "signature_version" character varying(32),
        "signatures_updated_at" TIMESTAMP WITH TIME ZONE,
        "daemon_active" boolean NOT NULL DEFAULT false,
        "last_scan_at" TIMESTAMP WITH TIME ZONE,
        "last_infected_count" integer NOT NULL DEFAULT 0,
        "quarantine_count" integer NOT NULL DEFAULT 0,
        "last_collected_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_antivirus_summaries" PRIMARY KEY ("item_id"),
        CONSTRAINT "FK_billing_antivirus_summaries_item"
          FOREIGN KEY ("item_id") REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_antivirus_scans" (
        "id" uuid NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "paths" jsonb NOT NULL DEFAULT '[]',
        "status" character varying(16) NOT NULL,
        "started_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "finished_at" TIMESTAMP WITH TIME ZONE,
        "scanned_files" integer,
        "infected_files" integer NOT NULL DEFAULT 0,
        "rejected_records" integer NOT NULL DEFAULT 0,
        "exit_code" integer,
        "warnings" boolean NOT NULL DEFAULT false,
        "findings" jsonb NOT NULL DEFAULT '[]',
        "findings_truncated" boolean NOT NULL DEFAULT false,
        "actor_user_id" uuid,
        "notified_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_antivirus_scans" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_antivirus_scans_item"
          FOREIGN KEY ("subscription_item_id") REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_antivirus_scans_item_started" ON "billing_antivirus_scans" ("subscription_item_id", "started_at")`,
    );
    // One running scan per service: makes the start check atomic.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_antivirus_scans_item_running" ON "billing_antivirus_scans" ("subscription_item_id") WHERE "status" = 'running'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_antivirus_scans"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_antivirus_summaries"`);
  }
}
