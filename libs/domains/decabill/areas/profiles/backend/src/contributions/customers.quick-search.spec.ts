import type { DataSource } from 'typeorm';

import { createSqlDataSource, readQuickSearchSql } from '../testing/search-sql.testing';

import { customerQuickSearchSources } from './customers.quick-search';

describe('search for customers', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, customerQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin customer-profiles": {
          "looksIn": "profile.customer_number, profile.company, profile.first_name, profile.last_name, profile.email, user.email",
          "sql": "SELECT "profile"."id" AS "id", COALESCE(COALESCE(NULLIF(TRIM("profile"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "profile"."first_name", "profile"."last_name")), '')), "profile"."customer_number") AS "title", "profile"."customer_number" AS "subtitle", "profile"."customer_number" AS "number" FROM "billing_customer_profiles" "profile" INNER JOIN "users" "user" ON "user"."id" = "profile"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "profile"."updated_at" DESC",
        },
      }
    `);
  });
});
