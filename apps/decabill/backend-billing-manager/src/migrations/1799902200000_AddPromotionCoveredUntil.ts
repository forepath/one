import { MigrationInterface, QueryRunner } from 'typeorm';

/** Promotions for N billing periods remember the last period they counted: it may be charged in several parts. */
export class AddPromotionCoveredUntil1799902200000 implements MigrationInterface {
  name = 'AddPromotionCoveredUntil1799902200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_promotion_redemptions" ADD COLUMN IF NOT EXISTS "covered_until" TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_invoice_promotion_applications" ADD COLUMN IF NOT EXISTS "previous_covered_until" TIMESTAMP`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_invoice_promotion_applications" DROP COLUMN IF EXISTS "previous_covered_until"`,
    );
    await queryRunner.query(`ALTER TABLE "billing_promotion_redemptions" DROP COLUMN IF EXISTS "covered_until"`);
  }
}
