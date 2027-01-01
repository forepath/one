import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Applications in swarms: installations and their operations belong to a server or to a swarm, templates can bring a
 * compose file of their own for swarms, swarms have servers that web addresses lead to, and stacks can have an owner.
 * What must not happen twice is kept apart by the database: open changes of an application, host names of a server.
 */
export class AddSwarmApplications1799903900000 implements MigrationInterface {
  name = 'AddSwarmApplications1799903900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_container_swarm_stacks"
        ADD COLUMN IF NOT EXISTS "owner_module" character varying(64),
        ADD COLUMN IF NOT EXISTS "owner_ref" character varying(128),
        ADD COLUMN IF NOT EXISTS "claimed" boolean NOT NULL DEFAULT false
    `);
    // Everything that was given to Docker already.
    await queryRunner.query(
      `UPDATE "billing_container_swarm_stacks" SET "claimed" = true WHERE "state" <> 'pending' OR "last_deployed_at" IS NOT NULL OR "revision" > 1`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_app_store_template_versions" ADD COLUMN IF NOT EXISTS "compose_swarm_yaml" text`,
    );

    await queryRunner.query(`
      ALTER TABLE "billing_app_store_installations"
        ALTER COLUMN "subscription_id" DROP NOT NULL,
        ALTER COLUMN "subscription_item_id" DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS "swarm_id" uuid,
        ADD COLUMN IF NOT EXISTS "status_code" character varying(32),
        ADD COLUMN IF NOT EXISTS "routes" jsonb NOT NULL DEFAULT '[]',
        ADD COLUMN IF NOT EXISTS "web_server" jsonb,
        ADD COLUMN IF NOT EXISTS "gateways" jsonb NOT NULL DEFAULT '{}',
        ADD COLUMN IF NOT EXISTS "web_error" character varying(500),
        ADD CONSTRAINT "CHK_billing_app_store_installations_target"
          CHECK (("swarm_id" IS NULL) = ("subscription_item_id" IS NOT NULL))
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_app_store_installations_swarm_name" ON "billing_app_store_installations" ("swarm_id", "name")`,
    );

    await queryRunner.query(`
      ALTER TABLE "billing_app_store_operations"
        ALTER COLUMN "subscription_item_id" DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS "swarm_id" uuid,
        ADD COLUMN IF NOT EXISTS "error_code" character varying(32),
        ADD COLUMN IF NOT EXISTS "progress" jsonb NOT NULL DEFAULT '{}',
        ADD COLUMN IF NOT EXISTS "planned" text,
        ADD COLUMN IF NOT EXISTS "lease_token" uuid,
        ADD COLUMN IF NOT EXISTS "leased_until" TIMESTAMP WITH TIME ZONE
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_app_store_operations_open" ON "billing_app_store_operations" ("installation_id") WHERE "swarm_id" IS NOT NULL AND "status" IN ('queued', 'waiting', 'running')`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_app_store_web_entries" (
        "swarm_id" uuid NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "mode" character varying(16) NOT NULL DEFAULT 'single',
        "servers" jsonb NOT NULL DEFAULT '[]',
        "generation" integer NOT NULL DEFAULT 1,
        "as_admin" boolean NOT NULL DEFAULT false,
        "gateway_key" text NOT NULL,
        "follow" jsonb NOT NULL DEFAULT '[]',
        "state" character varying(16) NOT NULL DEFAULT 'pending',
        "problem" character varying(32),
        "error" character varying(500),
        "lease_token" uuid,
        "leased_until" TIMESTAMP WITH TIME ZONE,
        "checked_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_app_store_web_entries" PRIMARY KEY ("swarm_id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_app_store_web_entries_tenant" ON "billing_app_store_web_entries" ("tenant_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_app_store_web_names" (
        "item_id" uuid NOT NULL,
        "fqdn" character varying(253) NOT NULL,
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "installation_id" uuid NOT NULL,
        CONSTRAINT "PK_billing_app_store_web_names" PRIMARY KEY ("item_id", "fqdn"),
        CONSTRAINT "FK_billing_app_store_web_names_installation" FOREIGN KEY ("installation_id")
          REFERENCES "billing_app_store_installations" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_app_store_web_names_installation" ON "billing_app_store_web_names" ("installation_id")`,
    );
    // Applications on single servers that exist already. Two with the same name (nothing kept them apart) both stay as
    // they are: the older one has it, and the other one is not held up by that as long as it does not change its name.
    await queryRunner.query(`
      INSERT INTO "billing_app_store_web_names" ("item_id", "fqdn", "tenant_id", "installation_id")
      SELECT i."subscription_item_id", h.value->>'fqdn', i."tenant_id", i."id"
      FROM "billing_app_store_installations" i
      CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(i."bindings"->'http') = 'object' THEN i."bindings"->'http' ELSE '{}'::jsonb END) AS h(key, value)
      WHERE i."subscription_item_id" IS NOT NULL
        AND jsonb_typeof(h.value) = 'object'
        AND h.value->>'enabled' = 'true'
        AND length(h.value->>'fqdn') BETWEEN 1 AND 253
      ORDER BY i."created_at", i."id"
      ON CONFLICT DO NOTHING
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_app_store_web_cleanups" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "swarm_id" uuid NOT NULL,
        "installation_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "subscription_id" uuid,
        "item_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_app_store_web_cleanups" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_app_store_web_cleanups_swarm" ON "billing_app_store_web_cleanups" ("tenant_id", "swarm_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_app_store_web_cleanups"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_app_store_web_names"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_app_store_web_entries"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_billing_app_store_operations_open"`);
    await queryRunner.query(`DELETE FROM "billing_app_store_installations" WHERE "swarm_id" IS NOT NULL`);
    await queryRunner.query(`
      ALTER TABLE "billing_app_store_operations"
        DROP COLUMN IF EXISTS "leased_until",
        DROP COLUMN IF EXISTS "lease_token",
        DROP COLUMN IF EXISTS "planned",
        DROP COLUMN IF EXISTS "progress",
        DROP COLUMN IF EXISTS "error_code",
        DROP COLUMN IF EXISTS "swarm_id",
        ALTER COLUMN "subscription_item_id" SET NOT NULL
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_billing_app_store_installations_swarm_name"`);
    await queryRunner.query(`
      ALTER TABLE "billing_app_store_installations"
        DROP CONSTRAINT IF EXISTS "CHK_billing_app_store_installations_target",
        DROP COLUMN IF EXISTS "web_error",
        DROP COLUMN IF EXISTS "gateways",
        DROP COLUMN IF EXISTS "web_server",
        DROP COLUMN IF EXISTS "routes",
        DROP COLUMN IF EXISTS "status_code",
        DROP COLUMN IF EXISTS "swarm_id",
        ALTER COLUMN "subscription_item_id" SET NOT NULL,
        ALTER COLUMN "subscription_id" SET NOT NULL
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_app_store_template_versions" DROP COLUMN IF EXISTS "compose_swarm_yaml"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_container_swarm_stacks"
        DROP COLUMN IF EXISTS "claimed",
        DROP COLUMN IF EXISTS "owner_ref",
        DROP COLUMN IF EXISTS "owner_module"
    `);
  }
}
