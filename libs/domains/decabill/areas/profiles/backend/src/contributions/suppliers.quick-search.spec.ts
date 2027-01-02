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
        "admin supplier-profiles": {
          "looksIn": "profile.supplier_number, profile.company, profile.first_name, profile.last_name, profile.email",
          "sql": "SELECT "profile"."id" AS "id", COALESCE(COALESCE(NULLIF(TRIM("profile"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "profile"."first_name", "profile"."last_name")), '')), "profile"."supplier_number") AS "title", "profile"."supplier_number" AS "subtitle", "profile"."supplier_number" AS "number" FROM "billing_supplier_profiles" "profile" WHERE "profile"."tenant_id" = 'tenant-a' ORDER BY "profile"."updated_at" DESC",
        },
      }
    `);
  });
});
