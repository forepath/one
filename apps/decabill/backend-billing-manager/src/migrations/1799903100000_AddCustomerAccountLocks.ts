import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lock of customer cloud and DNS accounts by staff: customers cannot lift it. Accounts whose last (de)activation was
 * made by staff (audit log) become locked, otherwise customers could still undo those.
 */
export class AddCustomerAccountLocks1799903100000 implements MigrationInterface {
  name = 'AddCustomerAccountLocks1799903100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [kind, idKey] of [
      ['cloud', 'customerCloudAccountId'],
      ['dns', 'customerDnsAccountId'],
    ]) {
      await queryRunner.query(`
        ALTER TABLE "billing_customer_${kind}_accounts"
          ADD COLUMN IF NOT EXISTS "locked_at" TIMESTAMP WITH TIME ZONE,
          ADD COLUMN IF NOT EXISTS "locked_by_user_id" uuid
      `);
      await queryRunner.query(`
        UPDATE "billing_customer_${kind}_accounts" account SET "locked_at" = last_change."created_at"
        FROM (
          SELECT DISTINCT ON (log."context"->>'${idKey}')
            log."context"->>'${idKey}' AS account_id, log."context"->>'byAdmin' AS by_admin, log."created_at"
          FROM "billing_audit_logs" log
          WHERE log."process" = 'customer_${kind}_account.update' AND log."context"->'changes' ? 'isActive'
          ORDER BY log."context"->>'${idKey}', log."created_at" DESC
        ) last_change
        WHERE last_change.account_id = account."id"::text AND last_change.by_admin = 'true'
          AND account."is_active" = false AND account."locked_at" IS NULL
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const kind of ['cloud', 'dns']) {
      await queryRunner.query(`
        ALTER TABLE "billing_customer_${kind}_accounts"
          DROP COLUMN IF EXISTS "locked_by_user_id",
          DROP COLUMN IF EXISTS "locked_at"
      `);
    }
  }
}
