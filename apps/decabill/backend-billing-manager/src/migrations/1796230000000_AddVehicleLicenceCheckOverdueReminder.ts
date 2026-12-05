import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `vehicle.licence_check.overdue` reminder marker: the daily fleet job notifies each driver's latest licence check once
 * when it becomes overdue. Existing checks already past their due date are marked as notified so the first run does
 * not replay the backlog.
 */
export class AddVehicleLicenceCheckOverdueReminder1796230000000 implements MigrationInterface {
  name = 'AddVehicleLicenceCheckOverdueReminder1796230000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_vehicle_licence_checks" ADD COLUMN IF NOT EXISTS "notified_overdue_at" TIMESTAMP WITH TIME ZONE NULL`,
    );
    await queryRunner.query(
      `UPDATE "billing_vehicle_licence_checks" SET "notified_overdue_at" = now()
        WHERE "notified_overdue_at" IS NULL AND "next_check_due" < CURRENT_DATE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_vehicle_licence_checks" DROP COLUMN IF EXISTS "notified_overdue_at"`);
  }
}
