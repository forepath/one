import type { DataSource } from 'typeorm';

import { createSqlDataSource, readQuickSearchSql } from '../testing/search-sql.testing';

import { providerAccountQuickSearchSources } from './provider-accounts.quick-search';

describe('search for provider accounts', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, providerAccountQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin cloud-accounts": {
          "looksIn": "account.name, account.provider_id",
          "sql": "SELECT "account"."id" AS "id", "account"."name" AS "title", "customer"."id" AS "parentId", COALESCE(NULLIF(TRIM("customer"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "customer"."first_name", "customer"."last_name")), '')) AS "subtitle" FROM "billing_customer_cloud_accounts" "account" INNER JOIN "users" "user" ON "user"."id" = "account"."user_id"  LEFT JOIN "billing_customer_profiles" "customer" ON "customer"."user_id" = "account"."user_id" WHERE "account"."tenant_id" = 'tenant-a' AND "user"."tenant_id" = 'tenant-a' ORDER BY "account"."updated_at" DESC",
        },
        "admin dns-accounts": {
          "looksIn": "account.name, account.provider_type",
          "sql": "SELECT "account"."id" AS "id", "account"."name" AS "title", "customer"."id" AS "parentId", COALESCE(NULLIF(TRIM("customer"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "customer"."first_name", "customer"."last_name")), '')) AS "subtitle" FROM "billing_customer_dns_accounts" "account" INNER JOIN "users" "user" ON "user"."id" = "account"."user_id"  LEFT JOIN "billing_customer_profiles" "customer" ON "customer"."user_id" = "account"."user_id" WHERE "account"."tenant_id" = 'tenant-a' AND "user"."tenant_id" = 'tenant-a' ORDER BY "account"."updated_at" DESC",
        },
        "customer cloud-accounts": {
          "looksIn": "account.name, account.provider_id",
          "sql": "SELECT "account"."id" AS "id", "account"."name" AS "title" FROM "billing_customer_cloud_accounts" "account" INNER JOIN "users" "user" ON "user"."id" = "account"."user_id" WHERE "account"."tenant_id" = 'tenant-a' AND "user"."tenant_id" = 'tenant-a' AND "account"."user_id" = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY "account"."updated_at" DESC",
        },
        "customer dns-accounts": {
          "looksIn": "account.name, account.provider_type",
          "sql": "SELECT "account"."id" AS "id", "account"."name" AS "title" FROM "billing_customer_dns_accounts" "account" INNER JOIN "users" "user" ON "user"."id" = "account"."user_id" WHERE "account"."tenant_id" = 'tenant-a' AND "user"."tenant_id" = 'tenant-a' AND "account"."user_id" = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY "account"."updated_at" DESC",
        },
      }
    `);
  });
});
