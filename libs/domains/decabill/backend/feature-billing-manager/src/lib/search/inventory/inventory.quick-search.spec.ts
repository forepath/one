import type { DataSource } from 'typeorm';

import { createSqlDataSource, readQuickSearchSql } from '../testing/search-sql.testing';

import { inventoryQuickSearchSources } from './inventory.quick-search';

describe('search for inventory', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, inventoryQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin inventory-articles": {
          "looksIn": "article.name, article.article_number, article.ean, article.manufacturer_part_number, article.supplier_article_number",
          "sql": "SELECT "article"."id" AS "id", "article"."name" AS "title", "article"."article_number" AS "subtitle", "article"."article_number" AS "number" FROM "billing_inventory_articles" "article" WHERE "article"."tenant_id" = 'tenant-a' ORDER BY "article"."updated_at" DESC",
        },
        "admin inventory-warehouses": {
          "looksIn": "warehouse.name, warehouse.code, warehouse.city",
          "sql": "SELECT "warehouse"."id" AS "id", "warehouse"."name" AS "title", "warehouse"."code" AS "subtitle", "warehouse"."code" AS "number", "warehouse"."code" AS "subtitle", "warehouse"."code" AS "number" FROM "billing_inventory_warehouses" "warehouse" WHERE "warehouse"."tenant_id" = 'tenant-a' ORDER BY "warehouse"."updated_at" DESC",
        },
      }
    `);
  });
});
