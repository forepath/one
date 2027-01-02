import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql } from '../testing/search-sql.testing';

import { meterIndexSources } from './metering.search';

describe('search for metering', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, meterIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "meters": "SELECT "MeterEntity"."id" AS "MeterEntity_id", "MeterEntity"."tenant_id" AS "MeterEntity_tenant_id", "MeterEntity"."key" AS "MeterEntity_key", "MeterEntity"."name" AS "MeterEntity_name", "MeterEntity"."description" AS "MeterEntity_description", "MeterEntity"."unit_label" AS "MeterEntity_unit_label", "MeterEntity"."aggregator" AS "MeterEntity_aggregator", "MeterEntity"."default_unit_price_net" AS "MeterEntity_default_unit_price_net", "MeterEntity"."default_included_usage" AS "MeterEntity_default_included_usage", "MeterEntity"."is_active" AS "MeterEntity_is_active", "MeterEntity"."created_at" AS "MeterEntity_created_at", "MeterEntity"."updated_at" AS "MeterEntity_updated_at" FROM "billing_meters" "MeterEntity" WHERE (("MeterEntity"."tenant_id" = 'tenant-a')) ORDER BY "MeterEntity"."created_at" ASC LIMIT 100 OFFSET 200",
      }
    `);
  });
});
