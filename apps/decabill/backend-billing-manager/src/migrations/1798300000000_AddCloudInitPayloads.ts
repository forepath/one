import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Remote cloud-init delivery: providers receive a small bootstrap stub that fetches the full user data from the
 * billing API. Payload content is encrypted at rest and wiped after acknowledgement or expiry.
 */
export class AddCloudInitPayloads1798300000000 implements MigrationInterface {
  name = 'AddCloudInitPayloads1798300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cloud_init_payloads" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_item_id" uuid NOT NULL,
        "token_hash" character varying(64),
        "content" text,
        "content_sha256" character varying(64) NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "fetch_count" integer NOT NULL DEFAULT 0,
        "fetched_at" TIMESTAMP WITH TIME ZONE,
        "acknowledged_at" TIMESTAMP WITH TIME ZONE,
        "wiped_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_cloud_init_payloads" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_cloud_init_payloads_item" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_cloud_init_payloads_item"
        ON "billing_cloud_init_payloads" ("subscription_item_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_cloud_init_payloads_pending_expiry"
        ON "billing_cloud_init_payloads" ("expires_at") WHERE "wiped_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cloud_init_payloads"`);
  }
}
