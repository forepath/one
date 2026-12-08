import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Shop and orders: one-time billing interval, order handling (instant / confirmation) for plans and articles,
 * `pending_confirmation` subscriptions, plan article modes (jsonb, no schema change), lending requests, stock
 * reservations (minimum stock, backorders), shop articles with pictures, customer delivery addresses and article
 * orders.
 */
export class AddShopAndOrders1797500000000 implements MigrationInterface {
  name = 'AddShopAndOrders1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE "billing_interval_type_enum" ADD VALUE IF NOT EXISTS 'once'`);
    await queryRunner.query(`ALTER TYPE "subscription_status_enum" ADD VALUE IF NOT EXISTS 'pending_confirmation'`);

    await queryRunner.query(
      `ALTER TABLE "billing_service_plans" ADD COLUMN IF NOT EXISTS "order_handling" varchar(16) NOT NULL DEFAULT 'instant'`,
    );

    // Base currency of plans (entered base price / fixed margin in it; EUR derived on save) and explicit per-currency
    // prices of inventory articles (any currency except the article's own, EUR included).
    await queryRunner.query(`
      ALTER TABLE "billing_service_plans"
        ADD COLUMN IF NOT EXISTS "base_currency" varchar(3) NOT NULL DEFAULT 'EUR',
        ADD COLUMN IF NOT EXISTS "base_currency_base_price" numeric(12,4) NULL,
        ADD COLUMN IF NOT EXISTS "base_currency_margin_fixed" numeric(12,4) NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_addons"
        ADD COLUMN IF NOT EXISTS "base_currency" varchar(3) NOT NULL DEFAULT 'EUR',
        ADD COLUMN IF NOT EXISTS "base_currency_base_price" numeric(12,4) NULL
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion',
         'inventory_article'))
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_currency"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK (
        "currency" ~ '^[A-Z]{3}$' AND ("currency" <> 'EUR' OR "target_type" = 'inventory_article')
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_subscriptions"
        ADD COLUMN IF NOT EXISTS "delivery_address" jsonb NULL,
        ADD COLUMN IF NOT EXISTS "confirmation_decided_at" timestamp NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_inventory_articles"
        ADD COLUMN IF NOT EXISTS "minimum_stock" numeric(14,3) NULL,
        ADD COLUMN IF NOT EXISTS "allow_backorders" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "shop_enabled" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "shop_title" varchar(255) NULL,
        ADD COLUMN IF NOT EXISTS "shop_description" text NULL,
        ADD COLUMN IF NOT EXISTS "shop_highlights" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS "shop_specifications" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS "shop_max_quantity_per_order" numeric(14,3) NULL,
        ADD COLUMN IF NOT EXISTS "order_handling" varchar(16) NOT NULL DEFAULT 'instant'
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_inventory_withdrawal_requests"
        ADD COLUMN IF NOT EXISTS "kind" varchar(16) NOT NULL DEFAULT 'withdrawal',
        ADD COLUMN IF NOT EXISTS "article_order_id" uuid NULL,
        ADD COLUMN IF NOT EXISTS "delivery_address" jsonb NULL,
        ADD COLUMN IF NOT EXISTS "lending_id" uuid NULL
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_inventory_withdrawal_requests" DROP CONSTRAINT IF EXISTS "CHK_billing_inventory_withdrawal_requests_status"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_withdrawal_requests" ADD CONSTRAINT "CHK_billing_inventory_withdrawal_requests_status"
        CHECK ("status" IN ('pending', 'accepted', 'rejected', 'cancelled'))
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_inventory_withdrawal_requests" DROP CONSTRAINT IF EXISTS "CHK_billing_inventory_withdrawal_requests_source"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_withdrawal_requests" ADD CONSTRAINT "CHK_billing_inventory_withdrawal_requests_source"
        CHECK ("source_type" IN ('offer', 'invoice', 'subscription', 'order'))
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_withdrawal_requests" ADD CONSTRAINT "CHK_billing_inventory_withdrawal_requests_kind"
        CHECK ("kind" IN ('withdrawal', 'lending'))
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_inventory_withdrawal_requests_pending_article"
        ON "billing_inventory_withdrawal_requests" ("tenant_id", "article_id") WHERE "status" = 'pending'
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_inventory_withdrawal_requests_subscription"
        ON "billing_inventory_withdrawal_requests" ("subscription_id") WHERE "subscription_id" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_inventory_withdrawal_requests_article_order"
        ON "billing_inventory_withdrawal_requests" ("article_order_id") WHERE "article_order_id" IS NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_inventory_lendings"
        ADD COLUMN IF NOT EXISTS "subscription_id" uuid NULL,
        ADD COLUMN IF NOT EXISTS "withdrawal_request_id" uuid NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_inventory_lendings_subscription"
        ON "billing_inventory_lendings" ("subscription_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_inventory_article_images" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "article_id" uuid NOT NULL,
        "stored_file_id" uuid NULL,
        "storage_key" varchar(512) NOT NULL,
        "file_name" varchar(255) NOT NULL,
        "content_type" varchar(128) NOT NULL,
        "byte_size" bigint NOT NULL,
        "alt_text" varchar(255) NULL,
        "position" int NOT NULL DEFAULT 0,
        "created_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_inventory_article_images" PRIMARY KEY ("id"),
        CONSTRAINT "fk_billing_inventory_article_images_article" FOREIGN KEY ("article_id")
          REFERENCES "billing_inventory_articles" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_inventory_article_images_article"
        ON "billing_inventory_article_images" ("tenant_id", "article_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_customer_delivery_addresses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "label" varchar(100) NULL,
        "recipient_name" varchar(255) NOT NULL,
        "company" varchar(255) NULL,
        "address_line_1" varchar(255) NOT NULL,
        "address_line_2" varchar(255) NULL,
        "postal_code" varchar(30) NOT NULL,
        "city" varchar(255) NOT NULL,
        "state" varchar(255) NULL,
        "country" varchar(2) NOT NULL,
        "phone" varchar(50) NULL,
        "is_default" boolean NOT NULL DEFAULT false,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_customer_delivery_addresses" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_customer_delivery_addresses_user"
        ON "billing_customer_delivery_addresses" ("tenant_id", "user_id")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_customer_delivery_addresses_default"
        ON "billing_customer_delivery_addresses" ("tenant_id", "user_id") WHERE "is_default" = true
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_article_orders" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "order_number" varchar(32) NOT NULL,
        "number_scope" varchar(64) NOT NULL DEFAULT '__shared__',
        "user_id" uuid NOT NULL,
        "status" varchar(24) NOT NULL,
        "delivery_address" jsonb NOT NULL,
        "currency" varchar(3) NOT NULL DEFAULT 'EUR',
        "total_net" numeric(14,4) NOT NULL DEFAULT 0,
        "customer_note" text NULL,
        "invoice_id" uuid NULL,
        "confirmed_at" timestamp NULL,
        "decided_by_user_id" uuid NULL,
        "decision_note" text NULL,
        "closed_at" timestamp NULL,
        "backorder_reason" varchar(255) NULL,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_article_orders" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_article_orders_number_scope_number"
        ON "billing_article_orders" ("number_scope", "order_number")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_article_orders_user" ON "billing_article_orders" ("tenant_id", "user_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_article_orders_status" ON "billing_article_orders" ("tenant_id", "status")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_article_order_lines" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "order_id" uuid NOT NULL,
        "position" int NOT NULL,
        "article_id" uuid NOT NULL,
        "article_number" varchar(32) NOT NULL,
        "name" varchar(255) NOT NULL,
        "unit" varchar(16) NOT NULL DEFAULT 'piece',
        "quantity" numeric(14,3) NOT NULL,
        "unit_price_net" numeric(12,4) NOT NULL,
        "tax_category" varchar(32) NOT NULL DEFAULT 'standard',
        "withdrawal_request_id" uuid NULL,
        CONSTRAINT "pk_billing_article_order_lines" PRIMARY KEY ("id"),
        CONSTRAINT "fk_billing_article_order_lines_order" FOREIGN KEY ("order_id")
          REFERENCES "billing_article_orders" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_billing_article_order_lines_article" FOREIGN KEY ("article_id")
          REFERENCES "billing_inventory_articles" ("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_article_order_lines_order" ON "billing_article_order_lines" ("order_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_article_order_lines_article" ON "billing_article_order_lines" ("article_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_article_order_lines"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_article_orders"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_customer_delivery_addresses"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_inventory_article_images"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_inventory_lendings_subscription"`);
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_lendings"
        DROP COLUMN IF EXISTS "withdrawal_request_id",
        DROP COLUMN IF EXISTS "subscription_id"
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_inventory_withdrawal_requests_article_order"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_inventory_withdrawal_requests_subscription"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_inventory_withdrawal_requests_pending_article"`);
    // Cancelled requests and order requests have no pre-shop equivalent: keep them as rejected / invoice requests.
    await queryRunner.query(
      `UPDATE "billing_inventory_withdrawal_requests" SET "status" = 'rejected' WHERE "status" = 'cancelled'`,
    );
    await queryRunner.query(
      `UPDATE "billing_inventory_withdrawal_requests" SET "source_type" = 'invoice' WHERE "source_type" = 'order'`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_inventory_withdrawal_requests" DROP CONSTRAINT IF EXISTS "CHK_billing_inventory_withdrawal_requests_kind"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_inventory_withdrawal_requests" DROP CONSTRAINT IF EXISTS "CHK_billing_inventory_withdrawal_requests_status"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_withdrawal_requests" ADD CONSTRAINT "CHK_billing_inventory_withdrawal_requests_status"
        CHECK ("status" IN ('pending', 'accepted', 'rejected'))
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_inventory_withdrawal_requests" DROP CONSTRAINT IF EXISTS "CHK_billing_inventory_withdrawal_requests_source"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_withdrawal_requests" ADD CONSTRAINT "CHK_billing_inventory_withdrawal_requests_source"
        CHECK ("source_type" IN ('offer', 'invoice', 'subscription'))
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_withdrawal_requests"
        DROP COLUMN IF EXISTS "lending_id",
        DROP COLUMN IF EXISTS "delivery_address",
        DROP COLUMN IF EXISTS "article_order_id",
        DROP COLUMN IF EXISTS "kind"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_inventory_articles"
        DROP COLUMN IF EXISTS "order_handling",
        DROP COLUMN IF EXISTS "shop_max_quantity_per_order",
        DROP COLUMN IF EXISTS "shop_specifications",
        DROP COLUMN IF EXISTS "shop_highlights",
        DROP COLUMN IF EXISTS "shop_description",
        DROP COLUMN IF EXISTS "shop_title",
        DROP COLUMN IF EXISTS "shop_enabled",
        DROP COLUMN IF EXISTS "allow_backorders",
        DROP COLUMN IF EXISTS "minimum_stock"
    `);
    // Enum values cannot be dropped in PostgreSQL: map rows back to values that existed before.
    await queryRunner.query(
      `UPDATE "billing_subscriptions" SET "status" = 'canceled' WHERE "status" = 'pending_confirmation'`,
    );
    await queryRunner.query(
      `UPDATE "billing_service_plans" SET "billing_interval_type" = 'year', "is_active" = false WHERE "billing_interval_type" = 'once'`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_subscriptions"
        DROP COLUMN IF EXISTS "confirmation_decided_at",
        DROP COLUMN IF EXISTS "delivery_address"
    `);
    await queryRunner.query(`DELETE FROM "billing_catalog_prices" WHERE "target_type" = 'inventory_article'`);
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_currency"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_currency" CHECK ("currency" ~ '^[A-Z]{3}$' AND "currency" <> 'EUR')`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_catalog_prices" DROP CONSTRAINT IF EXISTS "CHK_billing_catalog_prices_target_type"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_catalog_prices" ADD CONSTRAINT "CHK_billing_catalog_prices_target_type" CHECK ("target_type" IN
        ('service_plan', 'addon', 'meter', 'service_plan_meter', 'service_type_meter', 'addon_meter', 'promotion'))
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_addons"
        DROP COLUMN IF EXISTS "base_currency_base_price",
        DROP COLUMN IF EXISTS "base_currency"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_service_plans"
        DROP COLUMN IF EXISTS "base_currency_margin_fixed",
        DROP COLUMN IF EXISTS "base_currency_base_price",
        DROP COLUMN IF EXISTS "base_currency"
    `);
    await queryRunner.query(`ALTER TABLE "billing_service_plans" DROP COLUMN IF EXISTS "order_handling"`);
  }
}
