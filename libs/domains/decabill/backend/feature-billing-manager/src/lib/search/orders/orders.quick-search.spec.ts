import type { DataSource } from 'typeorm';

import { createSqlDataSource, readQuickSearchSql } from '../testing/search-sql.testing';

import { orderQuickSearchSources } from './orders.quick-search';

describe('search for orders', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, orderQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin article-orders": {
          "looksIn": "o.order_number, (SELECT string_agg(CONCAT_WS(' ', l.name, l.article_number), ' ') FROM billing_article_order_lines l WHERE l.order_id = o.id)",
          "sql": "SELECT "o"."id" AS "id", "o"."order_number" AS "title", COALESCE(NULLIF(TRIM("customer"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "customer"."first_name", "customer"."last_name")), '')) AS "subtitle", "o"."order_number" AS "number" FROM "billing_article_orders" "o" INNER JOIN "users" "user" ON "user"."id" = "o"."user_id"  LEFT JOIN "billing_customer_profiles" "customer" ON "customer"."user_id" = "o"."user_id" WHERE "o"."tenant_id" = 'tenant-a' AND "user"."tenant_id" = 'tenant-a' ORDER BY "o"."created_at" DESC",
        },
        "admin shipments": {
          "looksIn": "shipment.shipment_number, shipment.tracking_number",
          "sql": "SELECT "shipment"."id" AS "id", "shipment"."shipment_number" AS "title", COALESCE(NULLIF(TRIM("customer"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "customer"."first_name", "customer"."last_name")), '')) AS "subtitle", "shipment"."shipment_number" AS "number" FROM "billing_shipments" "shipment" INNER JOIN "users" "user" ON "user"."id" = "shipment"."user_id"  LEFT JOIN "billing_customer_profiles" "customer" ON "customer"."user_id" = "shipment"."user_id" WHERE "shipment"."tenant_id" = 'tenant-a' AND "user"."tenant_id" = 'tenant-a' ORDER BY "shipment"."created_at" DESC",
        },
        "customer article-orders": {
          "looksIn": "o.order_number, (SELECT string_agg(CONCAT_WS(' ', l.name, l.article_number), ' ') FROM billing_article_order_lines l WHERE l.order_id = o.id)",
          "sql": "SELECT "o"."id" AS "id", "o"."order_number" AS "title", (SELECT string_agg(l.name, ', ' ORDER BY l.position) FROM billing_article_order_lines l WHERE l.order_id = "o"."id") AS "subtitle", "o"."order_number" AS "number" FROM "billing_article_orders" "o" INNER JOIN "users" "user" ON "user"."id" = "o"."user_id" WHERE "o"."tenant_id" = 'tenant-a' AND "user"."tenant_id" = 'tenant-a' AND "o"."user_id" = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY "o"."created_at" DESC",
        },
        "customer shipments": {
          "looksIn": "shipment.shipment_number, shipment.tracking_number",
          "sql": "SELECT "shipment"."id" AS "id", "shipment"."shipment_number" AS "title", "shipment"."tracking_number" AS "subtitle", "shipment"."shipment_number" AS "number" FROM "billing_shipments" "shipment" INNER JOIN "users" "user" ON "user"."id" = "shipment"."user_id" WHERE "shipment"."tenant_id" = 'tenant-a' AND "shipment"."status" IN ('shipped', 'delivered') AND "user"."tenant_id" = 'tenant-a' AND "shipment"."user_id" = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY "shipment"."created_at" DESC",
        },
      }
    `);
  });
});
