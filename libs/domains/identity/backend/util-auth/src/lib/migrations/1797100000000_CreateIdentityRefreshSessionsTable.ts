import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Interactive console sessions (`users` / `saml` mode): rotating refresh tokens (SHA-256 hashes only) with idle and
 * absolute expiry. Access JWTs reference the row id as `sid` and die with it.
 */
export class CreateIdentityRefreshSessionsTable1797100000000 implements MigrationInterface {
  name = 'CreateIdentityRefreshSessionsTable1797100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "identity_refresh_sessions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "token_hash" varchar(64) NOT NULL,
        "previous_token_hash" varchar(64),
        "rotated_at" timestamp,
        "amr" varchar(16) NOT NULL,
        "token_version" integer NOT NULL DEFAULT 0,
        "last_used_at" timestamp NOT NULL,
        "idle_expires_at" timestamp NOT NULL,
        "absolute_expires_at" timestamp NOT NULL,
        "revoked_at" timestamp,
        "revoked_reason" varchar(32),
        "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_identity_refresh_sessions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_identity_refresh_sessions_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `COMMENT ON COLUMN "identity_refresh_sessions"."token_hash" IS 'SHA-256 (hex) of the current refresh token'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_identity_refresh_sessions_token_hash" ON "identity_refresh_sessions" ("token_hash")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_identity_refresh_sessions_previous_token_hash" ON "identity_refresh_sessions" ("previous_token_hash")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_identity_refresh_sessions_user_id" ON "identity_refresh_sessions" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_identity_refresh_sessions_absolute_expires_at" ON "identity_refresh_sessions" ("absolute_expires_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_identity_refresh_sessions_absolute_expires_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_identity_refresh_sessions_user_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_identity_refresh_sessions_previous_token_hash"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_identity_refresh_sessions_token_hash"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "identity_refresh_sessions"`);
  }
}
