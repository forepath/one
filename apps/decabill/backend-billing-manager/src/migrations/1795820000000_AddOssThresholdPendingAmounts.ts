import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The OSS EU threshold (10,000 EUR) is a legal EUR limit: cross-border B2C sales in other currencies are converted to
 * EUR at the invoice's issue date before they count. When no exchange rate exists at all for a currency, the amount
 * waits here (original currency, per invoice) and is added to the year's total as soon as a rate is available.
 */
export class AddOssThresholdPendingAmounts1795820000000 implements MigrationInterface {
  name = 'AddOssThresholdPendingAmounts1795820000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_oss_threshold_pending" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "calendar_year" integer NOT NULL,
        "invoice_id" uuid NOT NULL,
        "currency" character varying(3) NOT NULL,
        "amount" numeric(14,4) NOT NULL,
        "on_date" date NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_oss_threshold_pending" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_oss_threshold_pending_tenant_invoice" ON "billing_oss_threshold_pending" ("tenant_id", "invoice_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_oss_threshold_pending"`);
  }
}
