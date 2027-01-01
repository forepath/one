import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Alerts add-on: notification channels (addresses and secrets stored AES-256-GCM encrypted, application side), presets
 * and where they are used, rules with their state, the history with the messages sent, and server metrics collected
 * where no node agent reports them.
 */
export class AddAlertsAddon1799903500000 implements MigrationInterface {
  name = 'AddAlertsAddon1799903500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_alert_channels" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "name" character varying(100) NOT NULL,
        "target" text NOT NULL,
        "is_default" boolean NOT NULL DEFAULT false,
        "enabled" boolean NOT NULL DEFAULT true,
        "send_resolved" boolean NOT NULL DEFAULT true,
        "confirmed_at" TIMESTAMP WITH TIME ZONE,
        "confirmation_code" text,
        "confirmation_sent_at" TIMESTAMP WITH TIME ZONE,
        "confirmation_attempts" integer NOT NULL DEFAULT 0,
        "last_status" character varying(16),
        "last_error" character varying(32),
        "last_sent_at" TIMESTAMP WITH TIME ZONE,
        "failure_count" integer NOT NULL DEFAULT 0,
        "paused_until" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_alert_channels" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_alert_channels_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_channels_user" ON "billing_alert_channels" ("tenant_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_alert_channels_login" ON "billing_alert_channels" ("tenant_id", "user_id") WHERE "kind" = 'login_email'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_alert_channels_default" ON "billing_alert_channels" ("tenant_id", "user_id") WHERE "is_default"`,
    );

    // Without a user: provided by the operator to every customer of the tenant.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_alert_presets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid,
        "name" character varying(100) NOT NULL,
        "description" character varying(500),
        "version" integer NOT NULL DEFAULT 1,
        "rules" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_alert_presets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_alert_presets_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_presets_user" ON "billing_alert_presets" ("tenant_id", "user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_alert_preset_assignments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "preset_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "applied_version" integer NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_alert_preset_assignments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_alert_preset_assignments_preset_id" FOREIGN KEY ("preset_id")
          REFERENCES "billing_alert_presets" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_preset_assignments_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_preset_assignments_subscription_id" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_preset_assignments_subscription_item_id" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_alert_preset_assignments" ON "billing_alert_preset_assignments" ("preset_id", "subscription_item_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_preset_assignments_item" ON "billing_alert_preset_assignments" ("tenant_id", "subscription_item_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_alert_rules" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "origin" character varying(16) NOT NULL,
        "origin_key" character varying(200),
        "name" character varying(100) NOT NULL,
        "name_de" character varying(100),
        "severity" character varying(16) NOT NULL,
        "condition" jsonb NOT NULL,
        "channel_ids" jsonb,
        "reminder_minutes" integer,
        "enabled" boolean NOT NULL DEFAULT true,
        "enabled_override" boolean NOT NULL DEFAULT false,
        "muted_until" TIMESTAMP WITH TIME ZONE,
        "state" character varying(16) NOT NULL DEFAULT 'ok',
        "pending_since" TIMESTAMP WITH TIME ZONE,
        "incident_id" uuid,
        "last_value" double precision,
        "unit" character varying(32),
        "last_evaluated_at" TIMESTAMP WITH TIME ZONE,
        "source_failed_at" TIMESTAMP WITH TIME ZONE,
        "source_failures" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_alert_rules" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_alert_rules_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_rules_subscription_id" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_rules_subscription_item_id" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_alert_rules_origin" ON "billing_alert_rules" ("subscription_item_id", "origin", "origin_key") WHERE "origin_key" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_rules_item" ON "billing_alert_rules" ("tenant_id", "subscription_item_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_rules_user" ON "billing_alert_rules" ("tenant_id", "user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_alert_incidents" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "service_name" character varying(255) NOT NULL,
        "rule_id" uuid,
        "rule_name" character varying(100) NOT NULL,
        "rule_name_de" character varying(100),
        "severity" character varying(16) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'firing',
        "value" double precision,
        "threshold" double precision,
        "unit" character varying(32),
        "started_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "resolved_at" TIMESTAMP WITH TIME ZONE,
        "end_reason" character varying(16),
        "notified_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_billing_alert_incidents" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_alert_incidents_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_incidents_subscription_id" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_incidents_subscription_item_id" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_incidents_rule_id" FOREIGN KEY ("rule_id")
          REFERENCES "billing_alert_rules" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_incidents_user" ON "billing_alert_incidents" ("tenant_id", "user_id", "started_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_incidents_item" ON "billing_alert_incidents" ("tenant_id", "subscription_item_id", "started_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_incidents_rule" ON "billing_alert_incidents" ("rule_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_alert_deliveries" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "channel_id" uuid NOT NULL,
        "incident_id" uuid,
        "kind" character varying(16) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'queued',
        "attempts" integer NOT NULL DEFAULT 0,
        "http_status" integer,
        "error" character varying(32),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "finished_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_billing_alert_deliveries" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_alert_deliveries_channel_id" FOREIGN KEY ("channel_id")
          REFERENCES "billing_alert_channels" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_alert_deliveries_incident_id" FOREIGN KEY ("incident_id")
          REFERENCES "billing_alert_incidents" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_deliveries_channel" ON "billing_alert_deliveries" ("tenant_id", "channel_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_deliveries_incident" ON "billing_alert_deliveries" ("incident_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_deliveries_open" ON "billing_alert_deliveries" ("tenant_id", "created_at") WHERE "status" = 'queued'`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_alert_host_samples" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_item_id" uuid NOT NULL,
        "collected_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "metrics" jsonb NOT NULL,
        CONSTRAINT "PK_billing_alert_host_samples" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_alert_host_samples_subscription_item_id" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_host_samples_item" ON "billing_alert_host_samples" ("tenant_id", "subscription_item_id", "collected_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_alert_host_samples_collected" ON "billing_alert_host_samples" ("collected_at")`,
    );

    // Limits that outlive the records they count (keys hold ids or keyed hashes, never an address).
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_alert_counters" (
        "tenant_id" character varying(64) NOT NULL,
        "key" character varying(128) NOT NULL,
        "count" integer NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "PK_billing_alert_counters" PRIMARY KEY ("tenant_id", "key")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'billing_alert_counters',
      'billing_alert_host_samples',
      'billing_alert_deliveries',
      'billing_alert_incidents',
      'billing_alert_rules',
      'billing_alert_preset_assignments',
      'billing_alert_presets',
      'billing_alert_channels',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }
}
