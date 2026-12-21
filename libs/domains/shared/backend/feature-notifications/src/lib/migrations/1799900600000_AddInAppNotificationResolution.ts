import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Resolution of stored in-app notifications: problem events carry a resolve key (`<code>:<target>`); when the condition
 * clears, every open notification with that key is marked resolved (for all its recipients). The latest resolution per
 * key is recorded, so a problem stored after its resolution (concurrent relays) is stored resolved.
 */
export class AddInAppNotificationResolution1799900600000 implements MigrationInterface {
  name = 'AddInAppNotificationResolution1799900600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "in_app_notifications" ADD COLUMN IF NOT EXISTS "resolve_key" varchar(200) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "in_app_notifications" ADD COLUMN IF NOT EXISTS "resolved_at" timestamptz NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_in_app_notifications_open_resolve_key" ON "in_app_notifications" ("scope_key", "resolve_key") WHERE "resolved_at" IS NULL AND "resolve_key" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "in_app_notification_resolutions" (
        "scope_key" varchar(128) NOT NULL,
        "resolve_key" varchar(200) NOT NULL,
        "resolved_at" timestamptz NOT NULL,
        CONSTRAINT "pk_in_app_notification_resolutions" PRIMARY KEY ("scope_key", "resolve_key")
      )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "in_app_notification_resolutions"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_in_app_notifications_open_resolve_key"`);
    await queryRunner.query(`ALTER TABLE "in_app_notifications" DROP COLUMN IF EXISTS "resolved_at"`);
    await queryRunner.query(`ALTER TABLE "in_app_notifications" DROP COLUMN IF EXISTS "resolve_key"`);
  }
}
