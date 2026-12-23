import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Application Store add-on: template repositories (verified, signed index cache), verified template versions,
 * installations (Container Manager compose projects owned by the store) and their queued operations. Customer
 * values, generated secrets, outputs and rendered files are stored AES-256-GCM encrypted (application side); no SSH
 * keys or repository credentials are stored.
 */
export class AddApplicationStoreAddon1799901500000 implements MigrationInterface {
  name = 'AddApplicationStoreAddon1799901500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_app_store_repositories" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "name" character varying(64) NOT NULL,
        "url" character varying(512) NOT NULL,
        "ref" character varying(128) NOT NULL,
        "public_keys" text NOT NULL DEFAULT '',
        "trusted" boolean NOT NULL DEFAULT false,
        "is_default" boolean NOT NULL DEFAULT false,
        "enabled" boolean NOT NULL DEFAULT true,
        "status" character varying(16) NOT NULL DEFAULT 'pending',
        "error" text,
        "source_hash" character varying(64),
        "index" jsonb,
        "index_digest" character varying(64),
        "generated_at" TIMESTAMP WITH TIME ZONE,
        "resolved_commit" character varying(64),
        "key_fingerprint" character varying(64),
        "transport" character varying(8),
        "last_attempt_at" TIMESTAMP WITH TIME ZONE,
        "last_success_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_app_store_repositories" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_app_store_repositories_tenant_name" ON "billing_app_store_repositories" ("tenant_id", "name")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_app_store_template_versions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "repository_id" uuid NOT NULL,
        "app" character varying(64) NOT NULL,
        "version" character varying(64) NOT NULL,
        "manifest" jsonb NOT NULL,
        "compose_yaml" text NOT NULL,
        "readme_en" text,
        "readme_de" text,
        "icon_svg" text,
        "lint" jsonb NOT NULL DEFAULT '[]',
        "installable" boolean NOT NULL DEFAULT false,
        "digest" character varying(64) NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_app_store_template_versions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_app_store_template_versions_repository" FOREIGN KEY ("repository_id")
          REFERENCES "billing_app_store_repositories" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_app_store_template_versions" ON "billing_app_store_template_versions" ("repository_id", "app", "version")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_app_store_installations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "repository_id" uuid,
        "repository_name" character varying(64) NOT NULL,
        "app" character varying(64) NOT NULL,
        "version" character varying(64) NOT NULL,
        "app_version" character varying(64) NOT NULL,
        "name" character varying(41) NOT NULL,
        "project" character varying(63) NOT NULL,
        "role" character varying(16) NOT NULL DEFAULT 'app',
        "status" character varying(16) NOT NULL DEFAULT 'queued',
        "status_message" character varying(500),
        "user_values" text NOT NULL,
        "values" text,
        "outputs" text,
        "bindings" jsonb NOT NULL,
        "regenerate" jsonb NOT NULL DEFAULT '[]',
        "compose_yaml" text,
        "env_file" text,
        "previous_version" character varying(64),
        "previous_compose_yaml" text,
        "previous_env_file" text,
        "previous_values" text,
        "takedown_reason" character varying(500),
        "running_count" integer NOT NULL DEFAULT 0,
        "container_count" integer NOT NULL DEFAULT 0,
        "last_deployed_at" TIMESTAMP WITH TIME ZONE,
        "last_checked_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_app_store_installations" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_app_store_installations_item" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_app_store_installations_item_name" ON "billing_app_store_installations" ("subscription_item_id", "name")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_app_store_installations_subscription" ON "billing_app_store_installations" ("subscription_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_app_store_installations_user" ON "billing_app_store_installations" ("user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_app_store_operations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "installation_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'queued',
        "params" jsonb NOT NULL DEFAULT '{}',
        "actor_user_id" uuid,
        "as_admin" boolean NOT NULL DEFAULT false,
        "error" character varying(2000),
        "log" text,
        "queued_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "started_at" TIMESTAMP WITH TIME ZONE,
        "finished_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_billing_app_store_operations" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_app_store_operations_installation" FOREIGN KEY ("installation_id")
          REFERENCES "billing_app_store_installations" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_app_store_operations_installation" ON "billing_app_store_operations" ("installation_id", "queued_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_app_store_operations_status" ON "billing_app_store_operations" ("tenant_id", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_app_store_operations"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_app_store_installations"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_app_store_template_versions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_app_store_repositories"`);
  }
}
