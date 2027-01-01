import { MigrationInterface, QueryRunner } from 'typeorm';

/** Backups with paused containers: the option of a plan and the longest pause a backup was started with. */
export class AddBackupPause1799903800000 implements MigrationInterface {
  name = 'AddBackupPause1799903800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_backup_plans"
        ADD COLUMN IF NOT EXISTS "pause_containers" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "max_pause_seconds" smallint NOT NULL DEFAULT 60
    `);
    await queryRunner.query(`ALTER TABLE "billing_backup_runs" ADD COLUMN IF NOT EXISTS "pause_seconds" smallint`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_backup_runs" DROP COLUMN IF EXISTS "pause_seconds"`);
    await queryRunner.query(`
      ALTER TABLE "billing_backup_plans"
        DROP COLUMN IF EXISTS "max_pause_seconds",
        DROP COLUMN IF EXISTS "pause_containers"
    `);
  }
}
