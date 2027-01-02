import type { DataSource } from 'typeorm';

import { createSqlDataSource, readQuickSearchSql } from '../testing/search-sql.testing';

import { employeeQuickSearchSources } from './employees.quick-search';

describe('search for employees', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, employeeQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin employee-profiles": {
          "looksIn": "profile.employee_number, profile.first_name, profile.last_name, profile.email",
          "sql": "SELECT "profile"."id" AS "id", COALESCE(NULLIF(TRIM(CONCAT_WS(' ', "profile"."first_name", "profile"."last_name")), ''), "profile"."employee_number") AS "title", "profile"."employee_number" AS "subtitle", "profile"."employee_number" AS "number" FROM "billing_employee_profiles" "profile" WHERE "profile"."tenant_id" = 'tenant-a' ORDER BY "profile"."updated_at" DESC",
        },
      }
    `);
  });

  it('is only for administrators', () => {
    expect(employeeQuickSearchSources().map(({ adminOnly }) => adminOnly)).toEqual([true]);
  });
});
