import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql, readQuickSearchSql } from '../testing/search-sql.testing';

import { promotionQuickSearchSources } from './promotions.quick-search';
import { promotionIndexSources } from './promotions.search';

describe('search for promotions', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, promotionIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "promotions": "SELECT "PromotionEntity"."id" AS "PromotionEntity_id", "PromotionEntity"."tenant_id" AS "PromotionEntity_tenant_id", "PromotionEntity"."code" AS "PromotionEntity_code", "PromotionEntity"."name" AS "PromotionEntity_name", "PromotionEntity"."description" AS "PromotionEntity_description", "PromotionEntity"."redeemable_from" AS "PromotionEntity_redeemable_from", "PromotionEntity"."redeemable_to" AS "PromotionEntity_redeemable_to", "PromotionEntity"."max_total_redemptions" AS "PromotionEntity_max_total_redemptions", "PromotionEntity"."max_per_user_redemptions" AS "PromotionEntity_max_per_user_redemptions", "PromotionEntity"."is_active" AS "PromotionEntity_is_active", "PromotionEntity"."advantage_type" AS "PromotionEntity_advantage_type", "PromotionEntity"."advantage_config" AS "PromotionEntity_advantage_config", "PromotionEntity"."plan_scope" AS "PromotionEntity_plan_scope", "PromotionEntity"."applicable_plan_ids" AS "PromotionEntity_applicable_plan_ids", "PromotionEntity"."article_scope" AS "PromotionEntity_article_scope", "PromotionEntity"."applicable_article_ids" AS "PromotionEntity_applicable_article_ids", "PromotionEntity"."subscription_eligibility" AS "PromotionEntity_subscription_eligibility", "PromotionEntity"."created_at" AS "PromotionEntity_created_at", "PromotionEntity"."updated_at" AS "PromotionEntity_updated_at" FROM "billing_promotions" "PromotionEntity" WHERE (("PromotionEntity"."tenant_id" = 'tenant-a')) ORDER BY "PromotionEntity"."created_at" ASC LIMIT 100 OFFSET 200",
      }
    `);
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, promotionQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin promotions": {
          "looksIn": "entry.name, entry.code",
          "sql": "SELECT "entry"."id" AS "id", "entry"."name" AS "title", "entry"."code" AS "subtitle", "entry"."code" AS "number", "entry"."code" AS "subtitle", "entry"."code" AS "number" FROM "billing_promotions" "entry" WHERE "entry"."tenant_id" = 'tenant-a' ORDER BY "entry"."updated_at" DESC",
        },
      }
    `);
  });
});
