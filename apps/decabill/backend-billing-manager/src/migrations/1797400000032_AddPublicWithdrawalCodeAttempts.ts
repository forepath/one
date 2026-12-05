import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Public withdrawal hardening: wrong confirmation codes are counted (the request is invalidated after 5) and a
 * successful code check issues a confirmation token whose SHA-256 hash is stored; confirming requires the token.
 * Requests verified before this migration have no token hash: the customer enters the code once more.
 */
export class AddPublicWithdrawalCodeAttempts1797400000032 implements MigrationInterface {
  name = 'AddPublicWithdrawalCodeAttempts1797400000032';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_public_withdrawal_requests"
        ADD COLUMN IF NOT EXISTS "failed_code_attempts" integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "confirmation_token_hash" character varying(64) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_public_withdrawal_requests"
        DROP COLUMN IF EXISTS "confirmation_token_hash",
        DROP COLUMN IF EXISTS "failed_code_attempts"
    `);
  }
}
