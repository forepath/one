import { MigrationInterface, QueryRunner } from 'typeorm';

/** Issued records whose output language is frozen at issue (regenerations and copies reuse it). */
const FROZEN_LANGUAGE_TABLES = [
  'billing_invoices',
  'billing_invoice_void_documents',
  'billing_invoice_credit_documents',
  'billing_offers',
  'billing_dunning_notices',
  'billing_collection_cases',
  'billing_inventory_movements',
  'billing_postal_letters',
] as const;

/**
 * Multi-language outputs.
 *
 * - `billing_customer_profiles.language`, `billing_employee_profiles.language`: preferred output language of the
 *   customer / employee (`en`, `de`); null follows the default (`BILLING_DEFAULT_LANGUAGE`, else `en`).
 * - `language` on every issued record: the language the document was produced in. Existing rows were all produced
 *   in English, so they are set to `en` (nothing archived is regenerated).
 * - `billing_dunning_levels.translations`: per-language name / intro / closing texts (the plain columns are the
 *   default-language texts).
 */
export class AddOutputLanguages1799700000000 implements MigrationInterface {
  name = 'AddOutputLanguages1799700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_customer_profiles" ADD COLUMN IF NOT EXISTS "language" varchar(8) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_employee_profiles" ADD COLUMN IF NOT EXISTS "language" varchar(8) NULL`,
    );

    for (const table of FROZEN_LANGUAGE_TABLES) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "language" varchar(8) NULL`);
      await queryRunner.query(`UPDATE "${table}" SET "language" = 'en' WHERE "language" IS NULL`);
    }

    await queryRunner.query(`ALTER TABLE "billing_dunning_levels" ADD COLUMN IF NOT EXISTS "translations" jsonb NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_dunning_levels" DROP COLUMN IF EXISTS "translations"`);

    for (const table of [...FROZEN_LANGUAGE_TABLES].reverse()) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "language"`);
    }

    await queryRunner.query(`ALTER TABLE "billing_employee_profiles" DROP COLUMN IF EXISTS "language"`);
    await queryRunner.query(`ALTER TABLE "billing_customer_profiles" DROP COLUMN IF EXISTS "language"`);
  }
}
