import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Backups add-on: targets (customer storage), plans per service, backup sets, runs and restores. Target credentials
 * and set passwords are stored AES-256-GCM encrypted (application side). Sets, runs and restores have no foreign key
 * to the service on purpose: backups stay listed and restorable after a service ends.
 */
export class AddBackupsAddon1799902700000 implements MigrationInterface {
  name = 'AddBackupsAddon1799902700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_backup_targets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "name" character varying(100) NOT NULL,
        "type" character varying(16) NOT NULL,
        "config" jsonb NOT NULL DEFAULT '{}',
        "credentials" text NOT NULL,
        "is_default" boolean NOT NULL DEFAULT false,
        "status" character varying(16) NOT NULL DEFAULT 'unverified',
        "last_verified_at" TIMESTAMP WITH TIME ZONE,
        "last_error" character varying(64),
        "created_by_user_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_backup_targets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_backup_targets_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_targets_user" ON "billing_backup_targets" ("tenant_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_backup_targets_default" ON "billing_backup_targets" ("tenant_id", "user_id") WHERE "is_default"`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_backup_plans" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "name" character varying(100) NOT NULL,
        "enabled" boolean NOT NULL DEFAULT true,
        "target_id" uuid,
        "mode" character varying(16) NOT NULL DEFAULT 'incremental',
        "full_interval" character varying(16) NOT NULL DEFAULT 'never',
        "schedule" jsonb NOT NULL,
        "contents" jsonb NOT NULL,
        "retention" jsonb NOT NULL,
        "stop_containers" boolean NOT NULL DEFAULT false,
        "next_run_at" TIMESTAMP WITH TIME ZONE,
        "active_since" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "overdue_notified_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_backup_plans" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_backup_plans_item" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_backup_plans_target" FOREIGN KEY ("target_id")
          REFERENCES "billing_backup_targets" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_plans_item" ON "billing_backup_plans" ("subscription_item_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_plans_due" ON "billing_backup_plans" ("tenant_id", "enabled", "next_run_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_backup_sets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "target_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "plan_id" uuid,
        "path" character varying(255) NOT NULL,
        "password" text NOT NULL,
        "initialized" boolean NOT NULL DEFAULT false,
        "retired" boolean NOT NULL DEFAULT false,
        "last_check_at" TIMESTAMP WITH TIME ZONE,
        "cleanup_run_id" uuid,
        "cleanup_item_id" uuid,
        "cleanup_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_backup_sets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_backup_sets_target" FOREIGN KEY ("target_id")
          REFERENCES "billing_backup_targets" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_sets_item" ON "billing_backup_sets" ("tenant_id", "subscription_item_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_sets_target" ON "billing_backup_sets" ("target_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_backup_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "service_name" character varying(255) NOT NULL,
        "plan_id" uuid,
        "plan_name" character varying(100),
        "set_id" uuid,
        "kind" character varying(16) NOT NULL DEFAULT 'backup',
        "trigger" character varying(16) NOT NULL,
        "mode" character varying(16) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'queued',
        "contents" jsonb NOT NULL,
        "stop_containers" boolean NOT NULL DEFAULT false,
        "snapshots" jsonb NOT NULL DEFAULT '[]',
        "manifest" jsonb,
        "warnings" jsonb NOT NULL DEFAULT '[]',
        "files_total" bigint,
        "bytes_total" bigint,
        "bytes_added" bigint,
        "progress" smallint,
        "error" character varying(64),
        "log" text,
        "deleting" boolean NOT NULL DEFAULT false,
        "deleting_since" TIMESTAMP WITH TIME ZONE,
        "actor_user_id" uuid,
        "queued_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "started_at" TIMESTAMP WITH TIME ZONE,
        "finished_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_billing_backup_runs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_backup_runs_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_backup_runs_set" FOREIGN KEY ("set_id")
          REFERENCES "billing_backup_sets" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_runs_item" ON "billing_backup_runs" ("tenant_id", "subscription_item_id", "queued_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_runs_user" ON "billing_backup_runs" ("tenant_id", "user_id", "queued_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_runs_status" ON "billing_backup_runs" ("tenant_id", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_runs_set" ON "billing_backup_runs" ("set_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_runs_plan" ON "billing_backup_runs" ("plan_id", "finished_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_backup_restores" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "run_id" uuid NOT NULL,
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "service_name" character varying(255) NOT NULL,
        "selection" jsonb NOT NULL,
        "safety_run_id" uuid,
        "status" character varying(16) NOT NULL DEFAULT 'queued',
        "warnings" jsonb NOT NULL DEFAULT '[]',
        "error" character varying(64),
        "log" text,
        "actor_user_id" uuid,
        "queued_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "started_at" TIMESTAMP WITH TIME ZONE,
        "finished_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_billing_backup_restores" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_backup_restores_run" FOREIGN KEY ("run_id")
          REFERENCES "billing_backup_runs" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_restores_user" ON "billing_backup_restores" ("tenant_id", "user_id", "queued_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_backup_restores_status" ON "billing_backup_restores" ("tenant_id", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_backup_restores"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_backup_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_backup_sets"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_backup_plans"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_backup_targets"`);
  }
}
