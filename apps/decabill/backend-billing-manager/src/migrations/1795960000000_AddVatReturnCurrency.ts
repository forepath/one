import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Currency of a VAT return's figures: the VAT currency of the accounting country (EUR for euro countries, the
 * national currency for CH/LI, GB, NO, IS, CZ, DK, HU, PL, RO, SE), into which journal amounts are converted when the
 * functional currency differs. Returns computed before stay NULL (= the functional currency of the books).
 * `functional_result_amount`: the result in the functional currency (only for converted returns), so paying the full
 * result books the difference to the payment's rate as an exchange difference.
 */
export class AddVatReturnCurrency1795960000000 implements MigrationInterface {
  name = 'AddVatReturnCurrency1795960000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_accounting_vat_returns" ADD COLUMN IF NOT EXISTS "currency" character varying(3) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_accounting_vat_returns" ADD COLUMN IF NOT EXISTS "functional_result_amount" numeric(14,2) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_accounting_vat_returns" DROP COLUMN IF EXISTS "functional_result_amount"`,
    );
    await queryRunner.query(`ALTER TABLE "billing_accounting_vat_returns" DROP COLUMN IF EXISTS "currency"`);
  }
}
