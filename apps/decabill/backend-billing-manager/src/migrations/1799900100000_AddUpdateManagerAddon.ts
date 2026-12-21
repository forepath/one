import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Update Manager add-on: the last known update state per service (summary) and its runs (detached tasks on the host:
 * refresh, upgrade, install, remove, hold, automatic updates, reboot, tooling) with their log tail.
 */
export class AddUpdateManagerAddon1799900100000 implements MigrationInterface {
  name = 'AddUpdateManagerAddon1799900100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_update_manager_summaries" (
        "item_id" uuid NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "os_id" character varying(64),
        "os_version" character varying(32),
        "managers" jsonb NOT NULL DEFAULT '[]',
        "pending_count" integer NOT NULL DEFAULT 0,
        "security_count" integer NOT NULL DEFAULT 0,
        "reboot_required" boolean NOT NULL DEFAULT false,
        "automatic_updates" character varying(16),
        "tooling_installed" boolean NOT NULL DEFAULT false,
        "last_checked_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_update_manager_summaries" PRIMARY KEY ("item_id"),
        CONSTRAINT "FK_billing_update_manager_summaries_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_update_manager_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "action" character varying(32) NOT NULL,
        "manager" character varying(16),
        "packages" jsonb NOT NULL DEFAULT '[]',
        "run_option" character varying(16),
        "status" character varying(16) NOT NULL,
        "exit_code" integer,
        "log_tail" text,
        "actor_user_id" uuid,
        "as_admin" boolean NOT NULL DEFAULT false,
        "started_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "finished_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_update_manager_runs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_update_manager_runs_item" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_update_manager_runs_item_started" ON "billing_update_manager_runs" ("subscription_item_id", "started_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_update_manager_runs_status" ON "billing_update_manager_runs" ("tenant_id", "status")`,
    );
    // One running task per service (the console and API refuse a second one; this closes the race).
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_update_manager_runs_item_running" ON "billing_update_manager_runs" ("subscription_item_id") WHERE "status" = 'running'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_update_manager_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_update_manager_summaries"`);
  }
}
