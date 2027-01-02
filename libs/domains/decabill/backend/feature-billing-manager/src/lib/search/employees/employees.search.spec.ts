import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql, readQuickSearchSql } from '../testing/search-sql.testing';

import { employeeQuickSearchSources } from './employees.quick-search';
import { employeeIndexSources } from './employees.search';

describe('search for employees', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, employeeIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "employee-profiles": "SELECT "EmployeeProfileEntity"."id" AS "EmployeeProfileEntity_id", "EmployeeProfileEntity"."tenant_id" AS "EmployeeProfileEntity_tenant_id", "EmployeeProfileEntity"."user_id" AS "EmployeeProfileEntity_user_id", "EmployeeProfileEntity"."employee_number" AS "EmployeeProfileEntity_employee_number", "EmployeeProfileEntity"."number_scope" AS "EmployeeProfileEntity_number_scope", "EmployeeProfileEntity"."first_name" AS "EmployeeProfileEntity_first_name", "EmployeeProfileEntity"."last_name" AS "EmployeeProfileEntity_last_name", "EmployeeProfileEntity"."address_line_1" AS "EmployeeProfileEntity_address_line_1", "EmployeeProfileEntity"."address_line_2" AS "EmployeeProfileEntity_address_line_2", "EmployeeProfileEntity"."postal_code" AS "EmployeeProfileEntity_postal_code", "EmployeeProfileEntity"."city" AS "EmployeeProfileEntity_city", "EmployeeProfileEntity"."state" AS "EmployeeProfileEntity_state", "EmployeeProfileEntity"."country" AS "EmployeeProfileEntity_country", "EmployeeProfileEntity"."email" AS "EmployeeProfileEntity_email", "EmployeeProfileEntity"."phone" AS "EmployeeProfileEntity_phone", "EmployeeProfileEntity"."custom_data" AS "EmployeeProfileEntity_custom_data", "EmployeeProfileEntity"."hourly_cost_rate_net" AS "EmployeeProfileEntity_hourly_cost_rate_net", "EmployeeProfileEntity"."hourly_cost_rate_currency" AS "EmployeeProfileEntity_hourly_cost_rate_currency", "EmployeeProfileEntity"."trust_score" AS "EmployeeProfileEntity_trust_score", "EmployeeProfileEntity"."trust_level" AS "EmployeeProfileEntity_trust_level", "EmployeeProfileEntity"."trust_score_updated_at" AS "EmployeeProfileEntity_trust_score_updated_at", "EmployeeProfileEntity"."created_at" AS "EmployeeProfileEntity_created_at", "EmployeeProfileEntity"."updated_at" AS "EmployeeProfileEntity_updated_at", "EmployeeProfileEntity"."language" AS "EmployeeProfileEntity_language" FROM "billing_employee_profiles" "EmployeeProfileEntity" WHERE (("EmployeeProfileEntity"."tenant_id" = 'tenant-a')) ORDER BY "EmployeeProfileEntity"."created_at" ASC LIMIT 100 OFFSET 200",
      }
    `);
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
});
