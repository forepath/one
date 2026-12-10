import { MigrationInterface, QueryRunner } from 'typeorm';

/** Single-use 2FA backup codes (salted scrypt hashes, one batch per generation). */
export class CreateUserBackupCodes1797900000001 implements MigrationInterface {
  name = 'CreateUserBackupCodes1797900000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_backup_codes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "batch_id" uuid NOT NULL,
        "salt" varchar(64) NOT NULL,
        "code_hash" varchar(128) NOT NULL,
        "used_at" timestamp,
        "created_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_user_backup_codes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_user_backup_codes_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_user_backup_codes_user_id" ON "user_backup_codes" ("user_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "user_backup_codes"`);
  }
}
