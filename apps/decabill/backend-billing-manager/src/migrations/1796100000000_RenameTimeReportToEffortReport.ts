import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Project time reports are effort reports (work and travel):
 * - `billing_invoices.time_report_storage_key` → `effort_report_storage_key`
 * - spool jobs: kind `print.project_time_report` → `print.project_effort_report`, invoice document variant
 *   `time_report` → `effort_report` (queued and retried jobs keep working)
 *
 * The stored-file registry scope (`customerTimesheets` → `customerEffortReports`) is renamed at application
 * bootstrap instead: its rows are re-signed, which needs the signing secret.
 */
export class RenameTimeReportToEffortReport1796100000000 implements MigrationInterface {
  name = 'RenameTimeReportToEffortReport1796100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'billing_invoices' AND column_name = 'time_report_storage_key'
        ) THEN
          ALTER TABLE "billing_invoices" RENAME COLUMN "time_report_storage_key" TO "effort_report_storage_key";
        END IF;
      END $$;
    `);
    await queryRunner.query(
      `UPDATE "billing_spool_jobs" SET "kind" = 'print.project_effort_report' WHERE "kind" = 'print.project_time_report'`,
    );
    await queryRunner.query(
      `UPDATE "billing_spool_jobs"
         SET "payload" = jsonb_set("payload", '{variant}', '"effort_report"')
       WHERE "kind" = 'print.invoice_document' AND "payload"->>'variant' = 'time_report'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "billing_spool_jobs"
         SET "payload" = jsonb_set("payload", '{variant}', '"time_report"')
       WHERE "kind" = 'print.invoice_document' AND "payload"->>'variant' = 'effort_report'`,
    );
    await queryRunner.query(
      `UPDATE "billing_spool_jobs" SET "kind" = 'print.project_time_report' WHERE "kind" = 'print.project_effort_report'`,
    );
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'billing_invoices' AND column_name = 'effort_report_storage_key'
        ) THEN
          ALTER TABLE "billing_invoices" RENAME COLUMN "effort_report_storage_key" TO "time_report_storage_key";
        END IF;
      END $$;
    `);
  }
}
