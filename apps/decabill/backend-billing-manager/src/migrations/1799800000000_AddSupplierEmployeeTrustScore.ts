import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Trust score snapshot for supplier and employee profiles (same columns and semantics as
 * `billing_customer_profiles`, see AddCustomerProfileTrustScore1774400000000).
 */
export class AddSupplierEmployeeTrustScore1799800000000 implements MigrationInterface {
  name = 'AddSupplierEmployeeTrustScore1799800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['billing_supplier_profiles', 'billing_employee_profiles']) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "trust_score" integer`);
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "trust_level" character varying(16)`);
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "trust_score_updated_at" TIMESTAMP`);
      await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_${table}_trust_level" ON "${table}" ("trust_level")`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['billing_supplier_profiles', 'billing_employee_profiles']) {
      await queryRunner.query(`DROP INDEX IF EXISTS "idx_${table}_trust_level"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "trust_score_updated_at"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "trust_level"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "trust_score"`);
    }
  }
}
