import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql, readQuickSearchSql } from '../testing/search-sql.testing';

import { offerQuickSearchSources } from './offers.quick-search';
import { offerIndexSources } from './offers.search';

describe('search for offers', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, offerIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "offers": "SELECT "offer"."id" AS "offer_id", "offer"."user_id" AS "offer_user_id", "offer"."offer_number" AS "offer_offer_number", "offer"."number_scope" AS "offer_number_scope", "offer"."status" AS "offer_status", "offer"."currency" AS "offer_currency", "offer"."subtotal_net" AS "offer_subtotal_net", "offer"."tax_total" AS "offer_tax_total", "offer"."total_gross" AS "offer_total_gross", "offer"."tax_mode" AS "offer_tax_mode", "offer"."tax_country_code" AS "offer_tax_country_code", "offer"."tax_note" AS "offer_tax_note", "offer"."einvoice_tax_category_code" AS "offer_einvoice_tax_category_code", "offer"."resolved_tax_rate" AS "offer_resolved_tax_rate", "offer"."buyer_vat_id" AS "offer_buyer_vat_id", "offer"."buyer_country" AS "offer_buyer_country", "offer"."buyer_customer_type" AS "offer_buyer_customer_type", "offer"."issuer_country" AS "offer_issuer_country", "offer"."issuer_is_in_eu" AS "offer_issuer_is_in_eu", "offer"."expires_at" AS "offer_expires_at", "offer"."archived_at" AS "offer_archived_at", "offer"."accepted_at" AS "offer_accepted_at", "offer"."declined_at" AS "offer_declined_at", "offer"."expired_at" AS "offer_expired_at", "offer"."revoked_at" AS "offer_revoked_at", "offer"."sent_at" AS "offer_sent_at", "offer"."sent_via" AS "offer_sent_via", "offer"."notify_on_expiry" AS "offer_notify_on_expiry", "offer"."bill_to_open_positions" AS "offer_bill_to_open_positions", "offer"."payment_due_days" AS "offer_payment_due_days", "offer"."delivery_terms_code" AS "offer_delivery_terms_code", "offer"."delivery_terms_place" AS "offer_delivery_terms_place", "offer"."delivery_terms_text" AS "offer_delivery_terms_text", "offer"."note" AS "offer_note", "offer"."pdf_storage_key" AS "offer_pdf_storage_key", "offer"."invoicing_mode" AS "offer_invoicing_mode", "offer"."invoice_delay_days" AS "offer_invoice_delay_days", "offer"."accepted_by_admin" AS "offer_accepted_by_admin", "offer"."confirmation_number" AS "offer_confirmation_number", "offer"."confirmation_pdf_storage_key" AS "offer_confirmation_pdf_storage_key", "offer"."confirmation_sent_at" AS "offer_confirmation_sent_at", "offer"."confirmation_sent_via" AS "offer_confirmation_sent_via", "offer"."customer_order_reference" AS "offer_customer_order_reference", "offer"."customer_order_date" AS "offer_customer_order_date", "offer"."customer_contract_reference" AS "offer_customer_contract_reference", "offer"."customer_project_reference" AS "offer_customer_project_reference", "offer"."buyer_reference" AS "offer_buyer_reference", "offer"."customer_reference_required" AS "offer_customer_reference_required", "offer"."created_at" AS "offer_created_at", "offer"."updated_at" AS "offer_updated_at", "offer"."language" AS "offer_language", "user"."email" AS "userEmail" FROM "billing_offers" "offer" INNER JOIN "users" "user" ON "user"."id" = "offer"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "offer"."created_at" ASC",
      }
    `);
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, offerQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin offers": {
          "looksIn": "offer.offer_number, offer.customer_order_reference",
          "sql": "SELECT "offer"."id" AS "id", "offer"."offer_number" AS "title", COALESCE(NULLIF(TRIM("customer"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "customer"."first_name", "customer"."last_name")), '')) AS "subtitle", "offer"."offer_number" AS "number" FROM "billing_offers" "offer" INNER JOIN "users" "user" ON "user"."id" = "offer"."user_id"  LEFT JOIN "billing_customer_profiles" "customer" ON "customer"."user_id" = "offer"."user_id" WHERE "offer"."offer_number" IS NOT NULL AND "user"."tenant_id" = 'tenant-a' ORDER BY "offer"."created_at" DESC",
        },
        "customer offers": {
          "looksIn": "offer.offer_number, offer.customer_order_reference",
          "sql": "SELECT "offer"."id" AS "id", "offer"."offer_number" AS "title", "offer"."customer_order_reference" AS "subtitle", "offer"."offer_number" AS "number", CASE WHEN offer.status::text = 'archived' THEN 'open' ELSE 'history' END AS "section" FROM "billing_offers" "offer" INNER JOIN "users" "user" ON "user"."id" = "offer"."user_id" WHERE "offer"."offer_number" IS NOT NULL AND "offer"."status" IN ('archived', 'accepted', 'declined', 'expired') AND "user"."tenant_id" = 'tenant-a' AND "offer"."user_id" = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY "offer"."created_at" DESC",
        },
      }
    `);
  });
});
