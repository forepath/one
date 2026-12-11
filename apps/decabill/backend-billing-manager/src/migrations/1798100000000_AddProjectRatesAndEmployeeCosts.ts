import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Project rates in several currencies and internal employee costs:
 *
 * - `billing_catalog_prices` accepts the rate targets `project_hourly_rate`, `project_travel_km`,
 *   `project_travel_hour` and `employee_hourly_rate` (own base currency: an explicit EUR rate is allowed).
 * - `billing_projects.billing_currency` / `billing_fx_rate` / `billing_fx_rate_date`: the currency a project is billed
 *   in, frozen by its first bill. Projects that were already billed keep their project currency (rate 1).
 * - `billing_employee_profiles.hourly_cost_rate_net` / `hourly_cost_rate_currency`: internal hourly cost rate.
 * - `billing_project_time_entries.employee_user_id` (null = the recording account) and the frozen cost rate of time
 *   entries and business trips (`cost_rate_net`, `cost_currency`; null = not valued yet).
 */
export class AddProjectRatesAndEmployeeCosts1798100000000 implements MigrationInterface {
  name = 'AddProjectRatesAndEmployeeCosts1798100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article', 'shipping_rate', 'shipping_zone', 'project_hourly_rate', 'project_travel_km',
         'project_travel_hour', 'employee_hourly_rate'))
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_currency"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK (
        "currency" ~ '^[A-Z]{3}$'
        AND ("currency" <> 'EUR' OR "target_type" IN ('inventory_article', 'shipping_rate', 'shipping_zone',
          'project_hourly_rate', 'project_travel_km', 'project_travel_hour', 'employee_hourly_rate'))
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_projects"
        ADD COLUMN IF NOT EXISTS "billing_currency" varchar(3) NULL,
        ADD COLUMN IF NOT EXISTS "billing_fx_rate" numeric(18,8) NULL,
        ADD COLUMN IF NOT EXISTS "billing_fx_rate_date" date NULL
    `);
    // Already billed projects were billed in their project currency: freeze exactly that.
    await queryRunner.query(`
      UPDATE "billing_projects" p
         SET "billing_currency" = UPPER(LEFT(COALESCE(p."currency", 'EUR'), 3)),
             "billing_fx_rate" = 1,
             "billing_fx_rate_date" = CURRENT_DATE
       WHERE p."billing_currency" IS NULL
         AND (p."billed_amount_net" > 0
              OR EXISTS (SELECT 1 FROM "billing_project_time_entries" e
                          WHERE e."project_id" = p."id" AND e."billed_at" IS NOT NULL)
              OR EXISTS (SELECT 1 FROM "billing_vehicle_trips" t
                          WHERE t."project_id" = p."id" AND t."billed_at" IS NOT NULL)
              OR EXISTS (SELECT 1 FROM "billing_invoices" i
                          WHERE i."project_id" = p."id" AND i."status" <> 'draft'))
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_employee_profiles"
        ADD COLUMN IF NOT EXISTS "hourly_cost_rate_net" numeric(12,4) NULL,
        ADD COLUMN IF NOT EXISTS "hourly_cost_rate_currency" varchar(3) NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_project_time_entries"
        ADD COLUMN IF NOT EXISTS "employee_user_id" uuid NULL,
        ADD COLUMN IF NOT EXISTS "cost_rate_net" numeric(12,4) NULL,
        ADD COLUMN IF NOT EXISTS "cost_currency" varchar(3) NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_project_time_entries_employee"
        ON "billing_project_time_entries" (COALESCE("employee_user_id", "recorded_by_user_id"), "started_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_project_time_entries_unvalued"
        ON "billing_project_time_entries" ("started_at") WHERE "cost_rate_net" IS NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_vehicle_trips"
        ADD COLUMN IF NOT EXISTS "cost_rate_net" numeric(12,4) NULL,
        ADD COLUMN IF NOT EXISTS "cost_currency" varchar(3) NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_trips_unvalued"
        ON "billing_vehicle_trips" ("started_at")
        WHERE "cost_rate_net" IS NULL AND "driver_user_id" IS NOT NULL AND "voided_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_vehicle_trips_unvalued"`);
    await queryRunner.query(`
      ALTER TABLE "billing_vehicle_trips" DROP COLUMN IF EXISTS "cost_currency", DROP COLUMN IF EXISTS "cost_rate_net"
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_project_time_entries_unvalued"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_project_time_entries_employee"`);
    await queryRunner.query(`
      ALTER TABLE "billing_project_time_entries"
        DROP COLUMN IF EXISTS "cost_currency",
        DROP COLUMN IF EXISTS "cost_rate_net",
        DROP COLUMN IF EXISTS "employee_user_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_employee_profiles"
        DROP COLUMN IF EXISTS "hourly_cost_rate_currency",
        DROP COLUMN IF EXISTS "hourly_cost_rate_net"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_projects"
        DROP COLUMN IF EXISTS "billing_fx_rate_date",
        DROP COLUMN IF EXISTS "billing_fx_rate",
        DROP COLUMN IF EXISTS "billing_currency"
    `);
    await queryRunner.query(
      `DELETE FROM "billing_catalog_prices"
        WHERE "target_type" IN ('project_hourly_rate', 'project_travel_km', 'project_travel_hour', 'employee_hourly_rate')`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_currency"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK (
        "currency" ~ '^[A-Z]{3}$'
        AND ("currency" <> 'EUR' OR "target_type" IN ('inventory_article', 'shipping_rate', 'shipping_zone'))
      )
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article', 'shipping_rate', 'shipping_zone'))
    `);
  }
}
