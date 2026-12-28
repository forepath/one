import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Hetzner's location code for Singapore is `sin`. Service types keep a copy of the provider's schema, which offered the
 * unknown code `sgp` (orders with it were refused by the provider, so no subscription can use it).
 */
export class FixHetznerSingaporeLocation1799902500000 implements MigrationInterface {
  name = 'FixHetznerSingaporeLocation1799902500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "billing_service_types"
      SET "config_schema" = replace("config_schema"::text, '"sgp"', '"sin"')::jsonb
      WHERE "provider" = 'hetzner' AND "config_schema"::text LIKE '%"sgp"%'
    `);
    await queryRunner.query(`
      UPDATE "billing_service_plans" "plan"
      SET "provider_config_defaults" = jsonb_set("plan"."provider_config_defaults", '{location}', '"sin"')
      FROM "billing_service_types" "type"
      WHERE "type"."id" = "plan"."service_type_id"
        AND "type"."provider" = 'hetzner'
        AND "plan"."provider_config_defaults"->>'location' = 'sgp'
    `);
  }

  public async down(): Promise<void> {
    // The former code never existed at the provider: nothing to restore.
  }
}
