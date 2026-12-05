import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * App sessions get an absolute lifetime (`APP_SESSION_ABSOLUTE_TTL`, default 90 days). Existing sessions expire
 * 90 days after they were created.
 */
export class AddIdentityAppSessionExpiresAt1797100000002 implements MigrationInterface {
  name = 'AddIdentityAppSessionExpiresAt1797100000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "identity_app_sessions" ADD COLUMN "expires_at" timestamp`);
    await queryRunner.query(
      `UPDATE "identity_app_sessions" SET "expires_at" = "created_at" + INTERVAL '90 days' WHERE "expires_at" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "identity_app_sessions" DROP COLUMN IF EXISTS "expires_at"`);
  }
}
