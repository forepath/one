import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Standard service metrics: optional metrics script of cloud-init script add-ons (run over SSH on a schedule) and its
 * stored samples (one row per series and run, kept for the retention period).
 */
export class AddServiceMetrics1798500000000 implements MigrationInterface {
  name = 'AddServiceMetrics1798500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_addons" ADD COLUMN IF NOT EXISTS "metrics_script_template" text`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_addon_metric_samples" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "item_id" uuid NOT NULL,
        "subscription_addon_id" uuid NOT NULL,
        "chart_key" character varying(64) NOT NULL,
        "chart_title" character varying(80) NOT NULL,
        "unit" character varying(32) NOT NULL,
        "series_key" character varying(64) NOT NULL,
        "series_label" character varying(80) NOT NULL,
        "value" double precision NOT NULL,
        "collected_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_addon_metric_samples" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_addon_metric_samples_subscription_addon" FOREIGN KEY ("subscription_addon_id")
          REFERENCES "billing_subscription_addons"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_addon_metric_samples_addon_time"
        ON "billing_addon_metric_samples" ("subscription_addon_id", "collected_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_addon_metric_samples_time" ON "billing_addon_metric_samples" ("collected_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_addon_metric_samples"`);
    await queryRunner.query(`ALTER TABLE "billing_addons" DROP COLUMN IF EXISTS "metrics_script_template"`);
  }
}
