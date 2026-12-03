import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Currency conversion inside reporting queries (statistics, dashboards, cost centers across tenants).
 *
 * - `billing_fx_per_eur(currency, date)`: units of the currency per 1 EUR from `billing_accounting_fx_rates`, the
 *   latest rate on or before the date and at most 14 days old (a manual rate wins over the ECB rate of the same day);
 *   NULL when there is none.
 * - `billing_fx_convert(amount, currency, target, date)`: the amount in the target currency (cross rate over EUR,
 *   rounded to cents); NULL when a rate is missing, so reports can leave the amount out and say so.
 *
 * The same rules as `AccountingFxService.findRate` (rates table and its unique index already exist).
 */
export class AddFxConvertFunctions1795800000000 implements MigrationInterface {
  name = 'AddFxConvertFunctions1795800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION billing_fx_per_eur(cur text, on_date date) RETURNS numeric
      LANGUAGE sql STABLE AS $fx$
        SELECT CASE WHEN UPPER(cur) = 'EUR' THEN 1::numeric ELSE (
          SELECT r.rate FROM billing_accounting_fx_rates r
          WHERE r.currency = UPPER(cur) AND r.rate_date <= on_date AND r.rate_date >= on_date - 14
          ORDER BY r.rate_date DESC, (r.source = 'manual') DESC
          LIMIT 1
        ) END
      $fx$
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION billing_fx_convert(amount numeric, cur text, target text, on_date date) RETURNS numeric
      LANGUAGE sql STABLE AS $fx$
        SELECT CASE
          WHEN amount IS NULL THEN NULL
          WHEN UPPER(COALESCE(cur, target)) = UPPER(target) THEN amount
          ELSE ROUND(amount * billing_fx_per_eur(target, on_date) / billing_fx_per_eur(cur, on_date), 2)
        END
      $fx$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS billing_fx_convert(numeric, text, text, date)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS billing_fx_per_eur(text, date)`);
  }
}
