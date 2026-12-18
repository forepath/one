import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Custom notification routing.
 *
 * - `billing_customer_profiles.notification_routing`: recipient plus carbon copies per notification group (invoicing,
 *   payments, sales, contracts, service), AES-256-GCM encrypted JSON. Null on existing rows: everything keeps going to
 *   the profile email (else the account email), as before.
 * - `billing_customer_references.notification_route`: recipient plus carbon copies of the invoice based emails of
 *   documents that carry the reference (wins over the profile routing), AES-256-GCM encrypted JSON.
 */
export class AddCustomerNotificationRouting1799610000000 implements MigrationInterface {
  name = 'AddCustomerNotificationRouting1799610000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_customer_profiles" ADD COLUMN IF NOT EXISTS "notification_routing" text NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_customer_references" ADD COLUMN IF NOT EXISTS "notification_route" text NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_customer_references" DROP COLUMN IF EXISTS "notification_route"`);
    await queryRunner.query(`ALTER TABLE "billing_customer_profiles" DROP COLUMN IF EXISTS "notification_routing"`);
  }
}
