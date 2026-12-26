import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Retry state of servers whose deletion at the provider failed when their service ended. Existing rows stay empty: only
 * deletions that fail from now on are retried automatically.
 */
export class AddServerTeardownRetry1799901900000 implements MigrationInterface {
  name = 'AddServerTeardownRetry1799901900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_subscription_items"
        ADD COLUMN IF NOT EXISTS "teardown_attempts" integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "teardown_failed_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "teardown_next_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "teardown_last_error" text
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_subscription_items_teardown_next_at" ON "billing_subscription_items" ("teardown_next_at") WHERE "teardown_next_at" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_billing_subscription_items_teardown_next_at"`);
    await queryRunner.query(`
      ALTER TABLE "billing_subscription_items"
        DROP COLUMN IF EXISTS "teardown_last_error",
        DROP COLUMN IF EXISTS "teardown_next_at",
        DROP COLUMN IF EXISTS "teardown_failed_at",
        DROP COLUMN IF EXISTS "teardown_attempts"
    `);
  }
}
