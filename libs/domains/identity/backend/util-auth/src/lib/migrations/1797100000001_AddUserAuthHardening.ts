import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Brute-force and replay protection for local accounts:
 * - `user_auth_attempts`: per-account failure counters (exponential backoff) and security email send counters
 * - `users.email_confirmation_token_expires_at`: confirmation codes expire (outstanding codes get 24h from now)
 * - `users.totp_last_used_step`: last accepted TOTP time step (the same code cannot be used twice)
 *
 * Idempotent (`IF NOT EXISTS`): databases that already carry these columns from an earlier hardening migration
 * keep working.
 */
export class AddUserAuthHardening1797100000001 implements MigrationInterface {
  name = 'AddUserAuthHardening1797100000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_auth_attempts" (
        "user_id" uuid NOT NULL,
        "factor" varchar(32) NOT NULL,
        "failure_count" integer NOT NULL DEFAULT 0,
        "locked_until" timestamp,
        "window_started_at" timestamp,
        "last_event_at" timestamp,
        CONSTRAINT "PK_user_auth_attempts" PRIMARY KEY ("user_id", "factor"),
        CONSTRAINT "FK_user_auth_attempts_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_confirmation_token_expires_at" timestamp`,
    );
    await queryRunner.query(`
      UPDATE "users"
      SET "email_confirmation_token_expires_at" = CURRENT_TIMESTAMP + INTERVAL '24 hours'
      WHERE "email_confirmation_token" IS NOT NULL
    `);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "totp_last_used_step" integer`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "totp_last_used_step"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "email_confirmation_token_expires_at"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_auth_attempts"`);
  }
}
