import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Network add-on: IDS / IPS settings per service, presets (firewall rules, IDS / IPS settings) of customers and of the
 * provider, their assignments to services, and the preset a firewall rule came from.
 */
export class AddNetworkIpsAndPresets1799903600000 implements MigrationInterface {
  name = 'AddNetworkIpsAndPresets1799903600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Without a user the preset is provided to every customer (read-only for them).
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_network_manager_presets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "kind" character varying(16) NOT NULL,
        "user_id" uuid,
        "name" character varying(100) NOT NULL,
        "description" character varying(500) NOT NULL DEFAULT '',
        "spec" jsonb NOT NULL,
        "version" integer NOT NULL DEFAULT 1,
        "rollout_state" character varying(16) NOT NULL DEFAULT 'idle',
        "rollout_lease_until" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_network_manager_presets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_network_manager_presets_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_network_manager_presets_name" ON "billing_network_manager_presets" ("tenant_id", "kind", COALESCE("user_id", '00000000-0000-0000-0000-000000000000'::uuid), LOWER("name"))`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_network_manager_presets_rollout" ON "billing_network_manager_presets" ("tenant_id") WHERE "rollout_state" = 'running'`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_network_manager_preset_assignments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "preset_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "subscription_id" uuid NOT NULL,
        "item_id" uuid NOT NULL,
        "owner_user_id" uuid NOT NULL,
        "overrides" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "state" character varying(24) NOT NULL DEFAULT 'pending',
        "rollout_held" boolean NOT NULL DEFAULT false,
        "busy_rounds" integer NOT NULL DEFAULT 0,
        "busy_at" TIMESTAMP WITH TIME ZONE,
        "applied_version" integer,
        "applied_spec" jsonb,
        "issues" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "error" character varying(300),
        "applied_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_network_manager_preset_assignments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_network_manager_preset_assignments_preset" FOREIGN KEY ("preset_id")
          REFERENCES "billing_network_manager_presets" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_network_manager_preset_assignments_subscription" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_network_manager_preset_assignments" ON "billing_network_manager_preset_assignments" ("item_id", "preset_id")`,
    );
    // One IDS / IPS preset per service: two would contradict each other.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_network_manager_preset_assignments_ips" ON "billing_network_manager_preset_assignments" ("item_id") WHERE "kind" = 'ips'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_network_manager_preset_assignments_preset" ON "billing_network_manager_preset_assignments" ("preset_id", "created_at")`,
    );

    // Order between customers and the pause after a failure; survives detaching a service.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_network_manager_preset_rollouts" (
        "preset_id" uuid NOT NULL,
        "owner_user_id" uuid NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "attempted_at" TIMESTAMP WITH TIME ZONE,
        "failed_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_billing_network_manager_preset_rollouts" PRIMARY KEY ("preset_id", "owner_user_id"),
        CONSTRAINT "FK_billing_network_manager_preset_rollouts_preset" FOREIGN KEY ("preset_id")
          REFERENCES "billing_network_manager_presets" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_network_manager_preset_rollouts_user" FOREIGN KEY ("owner_user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_network_manager_ips" (
        "item_id" uuid NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'off',
        "status_changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "run_id" uuid,
        "heartbeat_at" TIMESTAMP WITH TIME ZONE,
        "removal_requested_at" TIMESTAMP WITH TIME ZONE,
        "error" character varying(300),
        "config" jsonb NOT NULL,
        "counters" jsonb,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_network_manager_ips" PRIMARY KEY ("item_id"),
        CONSTRAINT "FK_billing_network_manager_ips_subscription" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions" ("id") ON DELETE CASCADE
      )
    `);

    // The rule becomes an own rule of the service when its assignment goes.
    await queryRunner.query(
      `ALTER TABLE "billing_network_manager_rules" ADD COLUMN IF NOT EXISTS "preset_assignment_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_network_manager_rules" ADD COLUMN IF NOT EXISTS "preset_rule_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_network_manager_rules" ADD CONSTRAINT "FK_billing_network_manager_rules_preset_assignment"
        FOREIGN KEY ("preset_assignment_id") REFERENCES "billing_network_manager_preset_assignments" ("id") ON DELETE SET NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_network_manager_rules_preset" ON "billing_network_manager_rules" ("preset_assignment_id") WHERE "preset_assignment_id" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "ix_billing_network_manager_rules_preset"`);
    await queryRunner.query(
      `ALTER TABLE "billing_network_manager_rules" DROP CONSTRAINT IF EXISTS "FK_billing_network_manager_rules_preset_assignment"`,
    );
    await queryRunner.query(`ALTER TABLE "billing_network_manager_rules" DROP COLUMN IF EXISTS "preset_rule_id"`);
    await queryRunner.query(`ALTER TABLE "billing_network_manager_rules" DROP COLUMN IF EXISTS "preset_assignment_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_network_manager_ips"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_network_manager_preset_rollouts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_network_manager_preset_assignments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_network_manager_presets"`);
  }
}
