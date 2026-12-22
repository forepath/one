import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Personal live-notification preferences (in-app notifications): the "customer events" switch of admins and managers
 * (default on; a missing row means the defaults).
 */
export class AddUserNotificationPreferences1799900400000 implements MigrationInterface {
  name = 'AddUserNotificationPreferences1799900400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_user_notification_preferences" (
        "tenant_id" character varying(64) NOT NULL,
        "user_id" uuid NOT NULL,
        "customer_events" boolean NOT NULL DEFAULT true,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_user_notification_preferences" PRIMARY KEY ("tenant_id", "user_id"),
        CONSTRAINT "FK_billing_user_notification_preferences_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_user_notification_preferences"`);
  }
}
