import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql, readQuickSearchSql } from '../testing/search-sql.testing';

import { datevQuickSearchSources } from './datev.quick-search';
import { datevIndexSources } from './datev.search';

describe('search for datev', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, datevIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "datev-exports": "SELECT "DatevExportEntity"."id" AS "DatevExportEntity_id", "DatevExportEntity"."scope" AS "DatevExportEntity_scope", "DatevExportEntity"."tenant_id" AS "DatevExportEntity_tenant_id", "DatevExportEntity"."period_year" AS "DatevExportEntity_period_year", "DatevExportEntity"."period_month" AS "DatevExportEntity_period_month", "DatevExportEntity"."status" AS "DatevExportEntity_status", "DatevExportEntity"."storage_key" AS "DatevExportEntity_storage_key", "DatevExportEntity"."file_name" AS "DatevExportEntity_file_name", "DatevExportEntity"."booking_count" AS "DatevExportEntity_booking_count", "DatevExportEntity"."invoice_count" AS "DatevExportEntity_invoice_count", "DatevExportEntity"."debtor_count" AS "DatevExportEntity_debtor_count", "DatevExportEntity"."included_tenant_ids" AS "DatevExportEntity_included_tenant_ids", "DatevExportEntity"."error_message" AS "DatevExportEntity_error_message", "DatevExportEntity"."triggered_by" AS "DatevExportEntity_triggered_by", "DatevExportEntity"."started_at" AS "DatevExportEntity_started_at", "DatevExportEntity"."completed_at" AS "DatevExportEntity_completed_at", "DatevExportEntity"."created_at" AS "DatevExportEntity_created_at", "DatevExportEntity"."updated_at" AS "DatevExportEntity_updated_at" FROM "billing_datev_exports" "DatevExportEntity" WHERE (("DatevExportEntity"."tenant_id" = 'tenant-a')) ORDER BY "DatevExportEntity"."created_at" ASC LIMIT 100 OFFSET 200",
      }
    `);
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, datevQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin datev-exports": {
          "looksIn": "entry.file_name",
          "sql": "SELECT "entry"."id" AS "id", "entry"."file_name" AS "title", "entry"."file_name" AS "number" FROM "billing_datev_exports" "entry" WHERE "entry"."tenant_id" = 'tenant-a' AND "entry"."file_name" IS NOT NULL ORDER BY "entry"."created_at" DESC",
        },
      }
    `);
  });
});
