import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Docker swarms of the Containers add-on (servers of one customer in one Interconnect network), their stacks, local
 * volumes and history, and the Interconnect record of what other add-ons run on a network (open ports, members that must stay).
 */
export class AddContainerSwarms1799903700000 implements MigrationInterface {
  name = 'AddContainerSwarms1799903700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_container_swarms" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "name" character varying(64) NOT NULL,
        "description" character varying(500) NOT NULL DEFAULT '',
        "network_id" uuid NOT NULL,
        "state" character varying(16) NOT NULL DEFAULT 'planned',
        "cluster_id" character varying(64),
        "networks_ready" boolean NOT NULL DEFAULT false,
        "address_pool" character varying(18),
        "mtu" integer,
        "rotate_tokens" boolean NOT NULL DEFAULT false,
        "dissolve_force" boolean NOT NULL DEFAULT false,
        "published_ports" jsonb NOT NULL DEFAULT '[]',
        "error" character varying(300),
        "lease_token" uuid,
        "leased_until" TIMESTAMP WITH TIME ZONE,
        "started_at" TIMESTAMP WITH TIME ZONE,
        "last_checked_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_container_swarms" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_container_swarms_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_container_swarms_user" ON "billing_container_swarms" ("tenant_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_container_swarms_network" ON "billing_container_swarms" ("network_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_container_swarms_user_name" ON "billing_container_swarms" ("tenant_id", "user_id", "name")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_container_swarm_nodes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "swarm_id" uuid NOT NULL,
        "subscription_id" uuid NOT NULL,
        "item_id" uuid NOT NULL,
        "role" character varying(16) NOT NULL DEFAULT 'worker',
        "availability" character varying(16) NOT NULL DEFAULT 'active',
        "state" character varying(16) NOT NULL DEFAULT 'planned',
        "reason" character varying(32),
        "error" character varying(300),
        "docker_node_id" character varying(32),
        "address" character varying(15),
        "actual_role" character varying(16),
        "leader" boolean NOT NULL DEFAULT false,
        "task_count" integer NOT NULL DEFAULT 0,
        "facts" jsonb,
        "force_remove" boolean NOT NULL DEFAULT false,
        "leaving_since" TIMESTAMP WITH TIME ZONE,
        "joined_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_container_swarm_nodes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_container_swarm_nodes_swarm" FOREIGN KEY ("swarm_id")
          REFERENCES "billing_container_swarms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_container_swarm_nodes_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_container_swarm_nodes_swarm" ON "billing_container_swarm_nodes" ("swarm_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_container_swarm_nodes_item" ON "billing_container_swarm_nodes" ("item_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_container_swarm_stacks" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "swarm_id" uuid NOT NULL,
        "name" character varying(63) NOT NULL,
        "compose_yaml" text NOT NULL,
        "env_file" text,
        "published_ports" jsonb NOT NULL DEFAULT '[]',
        "state" character varying(16) NOT NULL DEFAULT 'pending',
        "error" character varying(2000),
        "waiting_since" TIMESTAMP WITH TIME ZONE,
        "stopped_services" jsonb NOT NULL DEFAULT '[]',
        "revision" integer NOT NULL DEFAULT 1,
        "last_deployed_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_container_swarm_stacks" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_container_swarm_stacks_swarm" FOREIGN KEY ("swarm_id")
          REFERENCES "billing_container_swarms"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_container_swarm_stacks_name" ON "billing_container_swarm_stacks" ("swarm_id", "name")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_container_swarm_volumes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "swarm_id" uuid NOT NULL,
        "stack_name" character varying(63) NOT NULL,
        "key" character varying(300) NOT NULL,
        "kind" character varying(16) NOT NULL,
        "path" character varying(4096),
        "earlier_name" character varying(255),
        "from_image" boolean NOT NULL DEFAULT false,
        "per_server" boolean NOT NULL DEFAULT false,
        "users" jsonb NOT NULL DEFAULT '[]',
        "item_id" uuid,
        "server_name" character varying(255),
        "state" character varying(16) NOT NULL DEFAULT 'planned',
        "reason" character varying(32),
        "candidates" jsonb NOT NULL DEFAULT '[]',
        "decision" jsonb,
        "placed_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_container_swarm_volumes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_container_swarm_volumes_swarm" FOREIGN KEY ("swarm_id")
          REFERENCES "billing_container_swarms"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_container_swarm_volumes_key" ON "billing_container_swarm_volumes" ("swarm_id", "stack_name", "key")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_container_swarm_volume_copies" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "volume_id" uuid NOT NULL,
        "item_id" uuid NOT NULL,
        "state" character varying(16) NOT NULL DEFAULT 'creating',
        "count" bigint NOT NULL DEFAULT 0,
        "used" boolean NOT NULL DEFAULT false,
        "held" boolean NOT NULL DEFAULT false,
        "restored_at" TIMESTAMP WITH TIME ZONE,
        "backup_at" TIMESTAMP WITH TIME ZONE,
        "seen_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_container_swarm_volume_copies" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_container_swarm_volume_copies_volume" FOREIGN KEY ("volume_id")
          REFERENCES "billing_container_swarm_volumes"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_container_swarm_volume_copies_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_container_swarm_volume_copies_item" ON "billing_container_swarm_volume_copies" ("volume_id", "item_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_container_swarm_changes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "swarm_id" uuid NOT NULL,
        "kind" character varying(48) NOT NULL,
        "status" character varying(16) NOT NULL,
        "details" jsonb NOT NULL DEFAULT '{}',
        "error" character varying(300),
        "actor_user_id" uuid,
        "as_admin" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_container_swarm_changes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_container_swarm_changes_swarm" FOREIGN KEY ("swarm_id")
          REFERENCES "billing_container_swarms"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_container_swarm_changes_swarm" ON "billing_container_swarm_changes" ("swarm_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_network_uses" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "network_id" uuid NOT NULL,
        "module_key" character varying(64) NOT NULL,
        "ref" character varying(128) NOT NULL,
        "label" character varying(128) NOT NULL,
        "member_ids" jsonb NOT NULL DEFAULT '[]',
        "ports" jsonb NOT NULL DEFAULT '[]',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_network_uses" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_interconnect_network_uses_network" FOREIGN KEY ("network_id")
          REFERENCES "billing_interconnect_networks"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_network_uses_network" ON "billing_interconnect_network_uses" ("network_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_interconnect_network_uses_ref" ON "billing_interconnect_network_uses" ("tenant_id", "module_key", "ref")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_network_uses"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_container_swarm_changes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_container_swarm_volume_copies"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_container_swarm_volumes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_container_swarm_stacks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_container_swarm_nodes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_container_swarms"`);
  }
}
