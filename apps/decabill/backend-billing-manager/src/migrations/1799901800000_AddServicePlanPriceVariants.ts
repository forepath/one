import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Base prices per orderable combination of a plan (provider, region, server type). Filled by the daily price
 * recalculation for plans with `auto_recalculate_price_daily`; empty until its next run, existing prices are unchanged.
 */
export class AddServicePlanPriceVariants1799901800000 implements MigrationInterface {
  name = 'AddServicePlanPriceVariants1799901800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_service_plan_price_variants" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "service_plan_id" uuid NOT NULL,
        "provider_id" character varying(64) NOT NULL,
        "region" character varying(64) NOT NULL,
        "server_type" character varying(100) NOT NULL,
        "base_price" numeric(12,4) NOT NULL,
        "provider_price" numeric(14,4),
        "provider_currency" character varying(3),
        "is_available" boolean NOT NULL DEFAULT true,
        "run_date" date NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_service_plan_price_variants" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_service_plan_price_variants_plan" FOREIGN KEY ("service_plan_id") REFERENCES "billing_service_plans"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_service_plan_price_variants" ON "billing_service_plan_price_variants" ("service_plan_id", "provider_id", "region", "server_type")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_service_plan_price_variants"`);
  }
}
