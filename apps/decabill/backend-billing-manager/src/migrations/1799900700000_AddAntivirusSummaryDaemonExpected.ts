import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Antivirus summaries remember whether the host runs the resident scanner (daemon mode): the action center lists
 * services whose expected scanner is down.
 */
export class AddAntivirusSummaryDaemonExpected1799900700000 implements MigrationInterface {
  name = 'AddAntivirusSummaryDaemonExpected1799900700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_antivirus_summaries" ADD COLUMN IF NOT EXISTS "daemon_expected" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_antivirus_summaries" DROP COLUMN IF EXISTS "daemon_expected"`);
  }
}
