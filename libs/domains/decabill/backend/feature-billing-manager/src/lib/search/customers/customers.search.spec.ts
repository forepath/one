import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql, readQuickSearchSql } from '../testing/search-sql.testing';

import { customerQuickSearchSources } from './customers.quick-search';
import { customerIndexSources } from './customers.search';

describe('search for customers', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, customerIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "customer-profiles": "SELECT "profile"."id" AS "profile_id", "profile"."user_id" AS "profile_user_id", "profile"."customer_number" AS "profile_customer_number", "profile"."number_scope" AS "profile_number_scope", "profile"."first_name" AS "profile_first_name", "profile"."last_name" AS "profile_last_name", "profile"."company" AS "profile_company", "profile"."customer_type" AS "profile_customer_type", "profile"."vat_id" AS "profile_vat_id", "profile"."vat_id_validation_status" AS "profile_vat_id_validation_status", "profile"."vat_id_validated_at" AS "profile_vat_id_validated_at", "profile"."vat_id_validation_source" AS "profile_vat_id_validation_source", "profile"."address_line_1" AS "profile_address_line_1", "profile"."address_line_2" AS "profile_address_line_2", "profile"."postal_code" AS "profile_postal_code", "profile"."city" AS "profile_city", "profile"."state" AS "profile_state", "profile"."country" AS "profile_country", "profile"."email" AS "profile_email", "profile"."phone" AS "profile_phone", "profile"."notification_routing" AS "profile_notification_routing", "profile"."preferred_delivery_channel" AS "profile_preferred_delivery_channel", "profile"."dunning_blocked" AS "profile_dunning_blocked", "profile"."stripe_customer_id" AS "profile_stripe_customer_id", "profile"."auto_billing_enabled" AS "profile_auto_billing_enabled", "profile"."default_payment_method_external_id" AS "profile_default_payment_method_external_id", "profile"."trust_score" AS "profile_trust_score", "profile"."trust_level" AS "profile_trust_level", "profile"."trust_score_updated_at" AS "profile_trust_score_updated_at", "profile"."custom_data" AS "profile_custom_data", "profile"."einvoice_format" AS "profile_einvoice_format", "profile"."buyer_reference" AS "profile_buyer_reference", "profile"."einvoice_endpoint" AS "profile_einvoice_endpoint", "profile"."billing_currency" AS "profile_billing_currency", "profile"."standing_order_reference" AS "profile_standing_order_reference", "profile"."order_reference_required" AS "profile_order_reference_required", "profile"."created_at" AS "profile_created_at", "profile"."updated_at" AS "profile_updated_at", "profile"."language" AS "profile_language" FROM "billing_customer_profiles" "profile" INNER JOIN "users" "user" ON "user"."id" = "profile"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "profile"."created_at" ASC",
      }
    `);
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
