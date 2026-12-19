import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Document signing PKI (`billing_signing_keys`): per tenant a root certificate, the platform seal key and one key per
 * signing party (ECDSA P-256). Private keys are AES-256-GCM encrypted by the application. One active key per owner
 * (partial unique index); retired keys stay for verification.
 *
 * Also `billing_stored_files.signature_kid`: key id of v2 registry signatures (`BILLING_FILE_SIGNING_KEYS` key ring);
 * existing v1 signatures keep verifying with `BILLING_FILE_SIGNING_SECRET`.
 */
export class AddSigningKeys1799710000000 implements MigrationInterface {
  name = 'AddSigningKeys1799710000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_signing_keys" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "kind" varchar(24) NOT NULL,
        "owner_type" varchar(24) NOT NULL,
        "owner_id" uuid NULL,
        "algorithm" varchar(24) NOT NULL,
        "public_key" text NOT NULL,
        "private_key" text NOT NULL,
        "certificate" text NOT NULL,
        "certificate_serial" varchar(64) NOT NULL,
        "fingerprint" varchar(80) NOT NULL,
        "subject_name" varchar(255) NOT NULL,
        "not_before" timestamptz NOT NULL,
        "not_after" timestamptz NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "retired_at" timestamptz NULL,
        CONSTRAINT "PK_billing_signing_keys" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_signing_keys_owner" ON "billing_signing_keys" ("tenant_id", "kind", "owner_type", "owner_id", "retired_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_signing_keys_fingerprint" ON "billing_signing_keys" ("fingerprint")`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_stored_files" ADD COLUMN IF NOT EXISTS "signature_kid" varchar(32) NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_signing_keys_active" ON "billing_signing_keys" ("tenant_id", "kind", "owner_type", COALESCE("owner_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "retired_at" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_stored_files" DROP COLUMN IF EXISTS "signature_kid"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_signing_keys"`);
  }
}
