import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Integrated stacks become integrated scripts (provisioning mode `module`): flag and stack key on billing_scripts, one
 * row per stack per tenant. The tenant child add-on settings of the stacks (billing_integrated_stack_settings) move into
 * those rows and the settings table is dropped. Stacks without settings get their row on startup
 * (IntegratedScriptCatalogService), which also keeps the rows integrated and active. Plans keep `integrated:<stackKey>`.
 */
export class AddIntegratedScripts1799300000000 implements MigrationInterface {
  name = 'AddIntegratedScripts1799300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_scripts"
        ADD COLUMN IF NOT EXISTS "is_integrated" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "module_key" character varying(100)
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_scripts_tenant_module_key"
      ON "billing_scripts" ("tenant_id", "module_key")
      WHERE "module_key" IS NOT NULL
    `);

    const hasSettings = await queryRunner.hasTable('billing_integrated_stack_settings');

    if (!hasSettings) {
      return;
    }

    // Names of the first-party stacks at the time of this migration; other stacks keep their key (renamable).
    await queryRunner.query(`
      INSERT INTO "billing_scripts" (
        "tenant_id", "key", "name", "provisioning_mode", "description",
        "child_addon_ids", "mandatory_child_addon_ids", "is_active", "is_integrated", "module_key"
      )
      SELECT
        s."tenant_id",
        CASE
          WHEN EXISTS (
            SELECT 1 FROM "billing_scripts" c WHERE c."tenant_id" = s."tenant_id" AND c."key" = s."stack_key"
          ) THEN LEFT(s."stack_key", 89) || '-integrated'
          ELSE s."stack_key"
        END,
        CASE s."stack_key"
          WHEN 'agenstra-controller' THEN 'Agenstra Controller'
          WHEN 'agenstra-manager' THEN 'Agenstra Manager'
          WHEN 'decabill-billing' THEN 'Decabill Billing'
          ELSE s."stack_key"
        END,
        'module',
        NULL,
        s."child_addon_ids",
        s."mandatory_child_addon_ids",
        true,
        true,
        s."stack_key"
      FROM "billing_integrated_stack_settings" s
      WHERE NOT EXISTS (
        SELECT 1 FROM "billing_scripts" m WHERE m."tenant_id" = s."tenant_id" AND m."module_key" = s."stack_key"
      )
    `);
    await queryRunner.query(`DROP TABLE "billing_integrated_stack_settings"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_integrated_stack_settings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "stack_key" character varying(100) NOT NULL,
        "child_addon_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "mandatory_child_addon_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_integrated_stack_settings" PRIMARY KEY ("id"),
        CONSTRAINT "uq_billing_integrated_stack_settings_tenant_key" UNIQUE ("tenant_id", "stack_key")
      )
    `);
    await queryRunner.query(`
      INSERT INTO "billing_integrated_stack_settings" ("tenant_id", "stack_key", "child_addon_ids", "mandatory_child_addon_ids")
      SELECT "tenant_id", "module_key", "child_addon_ids", "mandatory_child_addon_ids"
      FROM "billing_scripts"
      WHERE "is_integrated" = true AND "module_key" IS NOT NULL
      ON CONFLICT ("tenant_id", "stack_key") DO NOTHING
    `);
    await queryRunner.query(`DELETE FROM "billing_scripts" WHERE "is_integrated" = true`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_billing_scripts_tenant_module_key"`);
    await queryRunner.query(`
      ALTER TABLE "billing_scripts"
        DROP COLUMN IF EXISTS "module_key",
        DROP COLUMN IF EXISTS "is_integrated"
    `);
  }
}
