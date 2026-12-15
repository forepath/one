import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Node agents: one agent per subscription item (enrollment token hash, public identity keys, connection state),
 * the tenant signing keys of the protocol (private key encrypted at rest), the queued node actions (payload and output
 * encrypted at rest) and the host metric samples reported by the agents.
 */
export class AddNodeAgents1798900000000 implements MigrationInterface {
  name = 'AddNodeAgents1798900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_node_agents" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_item_id" uuid NOT NULL,
        "status" character varying(32) NOT NULL DEFAULT 'awaiting_enrollment',
        "enrollment_token_hash" character varying(64),
        "enrollment_expires_at" TIMESTAMP WITH TIME ZONE,
        "identity_public_key" character varying(64),
        "previous_identity_public_key" character varying(64),
        "identity_rotated_at" TIMESTAMP WITH TIME ZONE,
        "enrolled_at" TIMESTAMP WITH TIME ZONE,
        "revoked_at" TIMESTAMP WITH TIME ZONE,
        "agent_version" character varying(64),
        "protocol_version" integer,
        "host_facts" jsonb,
        "listener_port" integer,
        "listener_fingerprint" character varying(80),
        "connected" boolean NOT NULL DEFAULT false,
        "last_seen_at" TIMESTAMP WITH TIME ZONE,
        "last_connected_at" TIMESTAMP WITH TIME ZONE,
        "last_disconnected_at" TIMESTAMP WITH TIME ZONE,
        "offline_since" TIMESTAMP WITH TIME ZONE,
        "last_probe_at" TIMESTAMP WITH TIME ZONE,
        "last_probe_ok" boolean,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_node_agents" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_node_agents_status" CHECK ("status" IN ('awaiting_enrollment', 'enrolled', 'revoked')),
        CONSTRAINT "FK_billing_node_agents_item" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_node_agents_item" ON "billing_node_agents" ("subscription_item_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_node_agents_tenant_status" ON "billing_node_agents" ("tenant_id", "status")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_node_agents_token_hash"
        ON "billing_node_agents" ("enrollment_token_hash") WHERE "enrollment_token_hash" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_node_agent_server_keys" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "public_key" character varying(64) NOT NULL,
        "private_key" text NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "retired_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_billing_node_agent_server_keys" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_node_agent_server_keys_tenant"
        ON "billing_node_agent_server_keys" ("tenant_id", "retired_at")
    `);
    // One active key per tenant: concurrent first use by several processes cannot create two.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_node_agent_server_keys_active"
        ON "billing_node_agent_server_keys" ("tenant_id") WHERE "retired_at" IS NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_node_actions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "node_agent_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "kind" character varying(32) NOT NULL,
        "mode" character varying(16) NOT NULL,
        "purpose" character varying(64) NOT NULL,
        "payload" text,
        "status" character varying(16) NOT NULL DEFAULT 'queued',
        "timeout_ms" integer NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "dispatched_at" TIMESTAMP WITH TIME ZONE,
        "started_at" TIMESTAMP WITH TIME ZONE,
        "finished_at" TIMESTAMP WITH TIME ZONE,
        "exit_code" integer,
        "output" text,
        "error" character varying(500),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_node_actions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_node_actions_mode" CHECK ("mode" IN ('durable', 'interactive')),
        CONSTRAINT "FK_billing_node_actions_agent" FOREIGN KEY ("node_agent_id")
          REFERENCES "billing_node_agents"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_node_actions_agent_status" ON "billing_node_actions" ("node_agent_id", "status")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_node_actions_status_created" ON "billing_node_actions" ("status", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_node_actions_item_created"
        ON "billing_node_actions" ("subscription_item_id", "created_at")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_node_agent_metric_samples" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_item_id" uuid NOT NULL,
        "node_agent_id" uuid NOT NULL,
        "collected_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "metrics" jsonb NOT NULL,
        CONSTRAINT "PK_billing_node_agent_metric_samples" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_node_agent_metric_samples_agent" FOREIGN KEY ("node_agent_id")
          REFERENCES "billing_node_agents"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_node_agent_metric_samples_item_time"
        ON "billing_node_agent_metric_samples" ("subscription_item_id", "collected_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_node_agent_metric_samples_time"
        ON "billing_node_agent_metric_samples" ("collected_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_node_agent_metric_samples"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_node_actions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_node_agent_server_keys"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_node_agents"`);
  }
}
