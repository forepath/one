import type { DataSource } from 'typeorm';

import { createSqlDataSource, readQuickSearchSql } from '../testing/search-sql.testing';

import { supplierQuickSearchSources } from './suppliers.quick-search';

describe('search for suppliers', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, supplierQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin supplier-invoices": {
          "looksIn": "invoice.invoice_number, invoice.our_order_reference, invoice.buyer_reference",
          "sql": "SELECT "invoice"."id" AS "id", "invoice"."invoice_number" AS "title", COALESCE(NULLIF(TRIM("supplier"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "supplier"."first_name", "supplier"."last_name")), '')) AS "subtitle", "invoice"."invoice_number" AS "number" FROM "billing_supplier_invoices" "invoice" INNER JOIN "billing_supplier_profiles" "supplier" ON "supplier"."id" = "invoice"."supplier_id" WHERE "supplier"."tenant_id" = 'tenant-a' ORDER BY "invoice"."created_at" DESC",
        },
        "admin supplier-profiles": {
          "looksIn": "profile.supplier_number, profile.company, profile.first_name, profile.last_name, profile.email",
          "sql": "SELECT "profile"."id" AS "id", COALESCE(COALESCE(NULLIF(TRIM("profile"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "profile"."first_name", "profile"."last_name")), '')), "profile"."supplier_number") AS "title", "profile"."supplier_number" AS "subtitle", "profile"."supplier_number" AS "number" FROM "billing_supplier_profiles" "profile" WHERE "profile"."tenant_id" = 'tenant-a' ORDER BY "profile"."updated_at" DESC",
        },
      }
    `);
  });
});
