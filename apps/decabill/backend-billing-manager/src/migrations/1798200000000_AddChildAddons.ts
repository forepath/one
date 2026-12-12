import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Child addons: catalog addons and CloudInit configs may include further addons (optional or mandatory), and
 * integrated stacks get tenant settings holding their child addons. Existing plan addon lists stay unchanged.
 */
export class AddChildAddons1798200000000 implements MigrationInterface {
  name = 'AddChildAddons1798200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['billing_addons', 'billing_cloud_init_configs']) {
      await queryRunner.query(`
        ALTER TABLE "${table}"
          ADD COLUMN IF NOT EXISTS "child_addon_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
          ADD COLUMN IF NOT EXISTS "mandatory_child_addon_ids" jsonb NOT NULL DEFAULT '[]'::jsonb
      `);
    }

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
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_integrated_stack_settings"`);

    for (const table of ['billing_cloud_init_configs', 'billing_addons']) {
      await queryRunner.query(`
        ALTER TABLE "${table}"
          DROP COLUMN IF EXISTS "mandatory_child_addon_ids",
          DROP COLUMN IF EXISTS "child_addon_ids"
      `);
    }
  }
}
