import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Statutory withdrawal of article orders (before fulfilment started): the withdrawal time on the order, and public
 * withdrawal requests that target an article order instead of a subscription.
 */
export class AddArticleOrderWithdrawal1797600000001 implements MigrationInterface {
  name = 'AddArticleOrderWithdrawal1797600000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_article_orders" ADD COLUMN IF NOT EXISTS "withdrawn_at" timestamp NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "billing_public_withdrawal_requests" ALTER COLUMN "subscription_id" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_public_withdrawal_requests" ADD COLUMN IF NOT EXISTS "article_order_id" uuid NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_public_withdrawal_requests" DROP CONSTRAINT IF EXISTS "fk_billing_public_withdrawal_requests_article_order"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_public_withdrawal_requests" ADD CONSTRAINT "fk_billing_public_withdrawal_requests_article_order"
        FOREIGN KEY ("article_order_id") REFERENCES "billing_article_orders" ("id") ON DELETE CASCADE
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_public_withdrawal_requests" DROP CONSTRAINT IF EXISTS "CHK_billing_public_withdrawal_requests_target"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_public_withdrawal_requests" ADD CONSTRAINT "CHK_billing_public_withdrawal_requests_target"
        CHECK (num_nonnulls("subscription_id", "article_order_id") = 1)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_public_withdrawal_requests_article_order"
        ON "billing_public_withdrawal_requests" ("article_order_id") WHERE "article_order_id" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_public_withdrawal_requests_article_order"`);
    await queryRunner.query(
      `ALTER TABLE "billing_public_withdrawal_requests" DROP CONSTRAINT IF EXISTS "CHK_billing_public_withdrawal_requests_target"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_public_withdrawal_requests" DROP CONSTRAINT IF EXISTS "fk_billing_public_withdrawal_requests_article_order"`,
    );
    // Requests for article orders cannot exist without the column.
    await queryRunner.query(`DELETE FROM "billing_public_withdrawal_requests" WHERE "subscription_id" IS NULL`);
    await queryRunner.query(
      `ALTER TABLE "billing_public_withdrawal_requests" DROP COLUMN IF EXISTS "article_order_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_public_withdrawal_requests" ALTER COLUMN "subscription_id" SET NOT NULL`,
    );
    // Withdrawn orders keep their status value; the timestamp column goes.
    await queryRunner.query(`ALTER TABLE "billing_article_orders" DROP COLUMN IF EXISTS "withdrawn_at"`);
  }
}
