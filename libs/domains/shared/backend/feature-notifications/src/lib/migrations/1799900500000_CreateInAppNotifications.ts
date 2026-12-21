import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Stored in-app notifications (Decabill and Agenstra): one row per server event plus one recipient row per user with
 * the read state. Recipient rows disappear with their user; events without recipients are removed by the retention
 * cleanup.
 */
export class CreateInAppNotifications1799900500000 implements MigrationInterface {
  name = 'CreateInAppNotifications1799900500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "in_app_notifications" (
        "id" uuid NOT NULL,
        "scope_key" varchar(128) NOT NULL,
        "type" varchar(160) NOT NULL,
        "severity" varchar(16) NOT NULL,
        "source" varchar(64) NOT NULL,
        "params" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "default_message" jsonb NULL,
        "occurred_at" timestamptz NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_in_app_notifications_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_in_app_notifications_scope_occurred" ON "in_app_notifications" ("scope_key", "occurred_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "in_app_notification_recipients" (
        "notification_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "scope_key" varchar(128) NOT NULL,
        "occurred_at" timestamptz NOT NULL,
        "read_at" timestamptz NULL,
        CONSTRAINT "PK_in_app_notification_recipients" PRIMARY KEY ("notification_id", "user_id"),
        CONSTRAINT "FK_in_app_notification_recipients_notification" FOREIGN KEY ("notification_id")
          REFERENCES "in_app_notifications"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_in_app_notification_recipients_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_in_app_notification_recipients_user" ON "in_app_notification_recipients" ("scope_key", "user_id", "occurred_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "in_app_notification_recipients"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "in_app_notifications"`);
  }
}
