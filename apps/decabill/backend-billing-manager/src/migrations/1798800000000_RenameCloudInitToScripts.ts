import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * "Cloud-Init configs" become "Scripts": tables, constraints, stored keys and values follow the new names.
 * Encrypted JSON columns (subscription item / backorder / config change / cart / offer snapshots) cannot be changed in
 * SQL; their legacy `cloudInitConfigId(s)` keys are upgraded when read (`withLegacyScriptKeys`).
 */
export class RenameCloudInitToScripts1798800000000 implements MigrationInterface {
  name = 'RenameCloudInitToScripts1798800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_cloud_init_configs" RENAME TO "billing_scripts"`);
    await queryRunner.query(
      `ALTER TABLE "billing_scripts" RENAME CONSTRAINT "PK_billing_cloud_init_configs" TO "PK_billing_scripts"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_scripts" RENAME CONSTRAINT "uq_billing_cloud_init_configs_tenant_key" TO "uq_billing_scripts_tenant_key"`,
    );
    await queryRunner.query(
      `ALTER INDEX IF EXISTS "IDX_billing_cloud_init_configs_tenant_id" RENAME TO "IDX_billing_scripts_tenant_id"`,
    );

    await queryRunner.query(`ALTER TABLE "billing_cloud_init_payloads" RENAME TO "billing_script_payloads"`);
    await queryRunner.query(
      `ALTER TABLE "billing_script_payloads" RENAME CONSTRAINT "PK_billing_cloud_init_payloads" TO "PK_billing_script_payloads"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_script_payloads" RENAME CONSTRAINT "FK_billing_cloud_init_payloads_item" TO "FK_billing_script_payloads_item"`,
    );
    await queryRunner.query(
      `ALTER INDEX IF EXISTS "idx_billing_cloud_init_payloads_item" RENAME TO "idx_billing_script_payloads_item"`,
    );
    await queryRunner.query(
      `ALTER INDEX IF EXISTS "idx_billing_cloud_init_payloads_pending_expiry" RENAME TO "idx_billing_script_payloads_pending_expiry"`,
    );

    // Script add-ons.
    await queryRunner.query(
      `UPDATE "billing_addons" SET "implementation_type" = 'script' WHERE "implementation_type" = 'cloud_init_script'`,
    );

    // Plan defaults (plain jsonb): top-level keys and nested provisioning options.
    await queryRunner.query(renameJsonKeysSql('cloudInitConfigId', 'scriptId', 'cloudInitConfigIds', 'scriptIds'));

    // Contributor source "cloud-init" is now "script": job run bookkeeping and applied plugin migrations.
    await queryRunner.query(
      `UPDATE "billing_contributor_job_runs" SET "source" = 'script' WHERE "source" = 'cloud-init'`,
    );
    await queryRunner.query(
      `UPDATE "migrations" SET "name" = 'plugin__script__' || substring("name" from 21) WHERE "name" LIKE 'plugin\\_\\_cloud-init\\_\\_%'`,
    );

    // Console settings overrides.
    for (const [legacy, current] of SETTING_KEYS) {
      await queryRunner.query(
        `UPDATE "billing_settings_overrides" o SET "setting_key" = $2
         WHERE o."setting_key" = $1
           AND NOT EXISTS (
             SELECT 1 FROM "billing_settings_overrides" c WHERE c."scope_key" = o."scope_key" AND c."setting_key" = $2
           )`,
        [legacy, current],
      );
      // A scope that already had the current key keeps it; its legacy duplicate would be an orphaned override.
      await queryRunner.query(`DELETE FROM "billing_settings_overrides" WHERE "setting_key" = $1`, [legacy]);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [legacy, current] of SETTING_KEYS) {
      await queryRunner.query(
        `UPDATE "billing_settings_overrides" o SET "setting_key" = $1
         WHERE o."setting_key" = $2
           AND NOT EXISTS (
             SELECT 1 FROM "billing_settings_overrides" c WHERE c."scope_key" = o."scope_key" AND c."setting_key" = $1
           )`,
        [legacy, current],
      );
    }

    await queryRunner.query(
      `UPDATE "migrations" SET "name" = 'plugin__cloud-init__' || substring("name" from 17) WHERE "name" LIKE 'plugin\\_\\_script\\_\\_%'`,
    );
    await queryRunner.query(
      `UPDATE "billing_contributor_job_runs" SET "source" = 'cloud-init' WHERE "source" = 'script'`,
    );
    await queryRunner.query(renameJsonKeysSql('scriptId', 'cloudInitConfigId', 'scriptIds', 'cloudInitConfigIds'));
    await queryRunner.query(
      `UPDATE "billing_addons" SET "implementation_type" = 'cloud_init_script' WHERE "implementation_type" = 'script'`,
    );

    await queryRunner.query(
      `ALTER INDEX IF EXISTS "idx_billing_script_payloads_pending_expiry" RENAME TO "idx_billing_cloud_init_payloads_pending_expiry"`,
    );
    await queryRunner.query(
      `ALTER INDEX IF EXISTS "idx_billing_script_payloads_item" RENAME TO "idx_billing_cloud_init_payloads_item"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_script_payloads" RENAME CONSTRAINT "FK_billing_script_payloads_item" TO "FK_billing_cloud_init_payloads_item"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_script_payloads" RENAME CONSTRAINT "PK_billing_script_payloads" TO "PK_billing_cloud_init_payloads"`,
    );
    await queryRunner.query(`ALTER TABLE "billing_script_payloads" RENAME TO "billing_cloud_init_payloads"`);

    await queryRunner.query(
      `ALTER INDEX IF EXISTS "IDX_billing_scripts_tenant_id" RENAME TO "IDX_billing_cloud_init_configs_tenant_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_scripts" RENAME CONSTRAINT "uq_billing_scripts_tenant_key" TO "uq_billing_cloud_init_configs_tenant_key"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_scripts" RENAME CONSTRAINT "PK_billing_scripts" TO "PK_billing_cloud_init_configs"`,
    );
    await queryRunner.query(`ALTER TABLE "billing_scripts" RENAME TO "billing_cloud_init_configs"`);
  }
}

const SETTING_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['BILLING_CLOUD_INIT_REMOTE_DELIVERY', 'BILLING_SCRIPT_REMOTE_DELIVERY'],
  ['BILLING_CLOUD_INIT_PAYLOAD_TTL_MINUTES', 'BILLING_SCRIPT_PAYLOAD_TTL_MINUTES'],
  ['CLOUD_INIT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL', 'SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL'],
];

/**
 * Renames an id key and an id-list key in `billing_service_plans.provider_config_defaults`, at the top level and inside
 * the `provisioningOptions` array (an existing new key wins).
 */
function renameJsonKeysSql(fromId: string, toId: string, fromIds: string, toIds: string): string {
  const renameIn = (expr: string) => `
    CASE WHEN ${expr} ? '${fromId}'
      THEN (${expr} - '${fromId}') || jsonb_build_object('${toId}', COALESCE(${expr} -> '${toId}', ${expr} -> '${fromId}'))
      ELSE ${expr} END`;
  const top = `CASE WHEN d ? '${fromIds}'
      THEN (d - '${fromIds}') || jsonb_build_object('${toIds}', COALESCE(d -> '${toIds}', d -> '${fromIds}'))
      ELSE d END`;

  return `
    UPDATE "billing_service_plans" p
    SET "provider_config_defaults" = u.next
    FROM (
      SELECT id, (
        SELECT CASE
          WHEN jsonb_typeof(t -> 'provisioningOptions') = 'array' THEN jsonb_set(
            t,
            '{provisioningOptions}',
            (SELECT COALESCE(jsonb_agg(${renameIn('o')} ORDER BY idx), '[]'::jsonb)
             FROM jsonb_array_elements(t -> 'provisioningOptions') WITH ORDINALITY AS e(o, idx))
          )
          ELSE t
        END
        FROM (SELECT ${renameIn(`(${top})`)} AS t FROM (SELECT p2."provider_config_defaults" AS d) s) r
      ) AS next
      FROM "billing_service_plans" p2
      WHERE p2."provider_config_defaults"::text LIKE '%${fromId}%'
    ) u
    WHERE p.id = u.id`;
}
