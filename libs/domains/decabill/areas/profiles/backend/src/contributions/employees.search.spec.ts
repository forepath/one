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
        "employee-profiles": "SELECT "profile"."id" AS "profile_id", "profile"."tenant_id" AS "profile_tenant_id", "profile"."user_id" AS "profile_user_id", "profile"."employee_number" AS "profile_employee_number", "profile"."number_scope" AS "profile_number_scope", "profile"."first_name" AS "profile_first_name", "profile"."last_name" AS "profile_last_name", "profile"."address_line_1" AS "profile_address_line_1", "profile"."address_line_2" AS "profile_address_line_2", "profile"."postal_code" AS "profile_postal_code", "profile"."city" AS "profile_city", "profile"."state" AS "profile_state", "profile"."country" AS "profile_country", "profile"."email" AS "profile_email", "profile"."phone" AS "profile_phone", "profile"."custom_data" AS "profile_custom_data", "profile"."hourly_cost_rate_net" AS "profile_hourly_cost_rate_net", "profile"."hourly_cost_rate_currency" AS "profile_hourly_cost_rate_currency", "profile"."trust_score" AS "profile_trust_score", "profile"."trust_level" AS "profile_trust_level", "profile"."trust_score_updated_at" AS "profile_trust_score_updated_at", "profile"."created_at" AS "profile_created_at", "profile"."updated_at" AS "profile_updated_at", "profile"."language" AS "profile_language" FROM "billing_employee_profiles" "profile" WHERE "profile"."tenant_id" = 'tenant-a' ORDER BY "profile"."created_at" ASC LIMIT 100 OFFSET 200",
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
