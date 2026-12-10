import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WebAuthn as a login second factor:
 * - `user_webauthn_credentials`: registered credentials (public key, signature counter, name) per user
 * - `users.webauthn_user_handle`: opaque, random WebAuthn user handle (never the user id or email)
 *
 * Challenges reuse the single-use `identity_external_auth_states` store (kind `webauthn_challenge`).
 */
export class CreateUserWebAuthnCredentials1797900000000 implements MigrationInterface {
  name = 'CreateUserWebAuthnCredentials1797900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_webauthn_credentials" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "credential_id" varchar(1024) NOT NULL,
        "public_key" bytea NOT NULL,
        "sign_count" bigint NOT NULL DEFAULT 0,
        "transports" text,
        "aaguid" varchar(36),
        "device_type" varchar(16) NOT NULL DEFAULT 'singleDevice',
        "backed_up" boolean NOT NULL DEFAULT false,
        "name" varchar(64) NOT NULL,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "last_used_at" timestamp,
        CONSTRAINT "PK_user_webauthn_credentials" PRIMARY KEY ("id"),
        CONSTRAINT "FK_user_webauthn_credentials_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_user_webauthn_credentials_credential_id" ON "user_webauthn_credentials" ("credential_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_user_webauthn_credentials_user_id" ON "user_webauthn_credentials" ("user_id")`,
    );
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "webauthn_user_handle" varchar(64)`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_users_webauthn_user_handle" ON "users" ("webauthn_user_handle")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_users_webauthn_user_handle"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "webauthn_user_handle"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_webauthn_credentials"`);
  }
}
