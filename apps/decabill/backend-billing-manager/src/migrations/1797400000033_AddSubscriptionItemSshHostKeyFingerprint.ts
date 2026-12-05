import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * SSH host key pinning (trust on first use): the SHA-256 fingerprint of a server's host key, stored encrypted
 * (AES-256-GCM, like the SSH private key) per subscription item. Existing servers pin on their next connection.
 */
export class AddSubscriptionItemSshHostKeyFingerprint1797400000033 implements MigrationInterface {
  name = 'AddSubscriptionItemSshHostKeyFingerprint1797400000033';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_items" ADD COLUMN IF NOT EXISTS "ssh_host_key_fingerprint" text NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_items" DROP COLUMN IF EXISTS "ssh_host_key_fingerprint"`,
    );
  }
}
