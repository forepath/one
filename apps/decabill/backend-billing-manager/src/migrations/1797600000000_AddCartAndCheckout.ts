import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Persisted shopping cart (articles and configured plans), checkout records (incl. the legal acceptance) and
 * promotions for shop articles:
 * - promotions get a plan scope (all / selected / none; existing rows keep their behaviour), an article scope (default
 *   none: existing codes do not start to apply to articles) and the percentage advantage type;
 * - a redemption belongs to a subscription OR an article order (with the article ids it covers).
 */
export class AddCartAndCheckout1797600000000 implements MigrationInterface {
  name = 'AddCartAndCheckout1797600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_carts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "delivery_address_id" uuid NULL,
        "customer_note" text NULL,
        "revision" int NOT NULL DEFAULT 0,
        "checkout_started_at" timestamp NULL,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_carts" PRIMARY KEY ("id"),
        CONSTRAINT "uq_billing_carts_tenant_user" UNIQUE ("tenant_id", "user_id"),
        CONSTRAINT "fk_billing_carts_delivery_address" FOREIGN KEY ("delivery_address_id")
          REFERENCES "billing_customer_delivery_addresses" ("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cart_items" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "cart_id" uuid NOT NULL,
        "position" int NOT NULL,
        "kind" varchar(16) NOT NULL,
        "article_id" uuid NULL,
        "quantity" numeric(14,3) NULL,
        "plan_id" uuid NULL,
        "addon_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "requested_config" text NULL,
        "addon_configs" text NULL,
        "promotion_code" varchar(64) NULL,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_cart_items" PRIMARY KEY ("id"),
        CONSTRAINT "fk_billing_cart_items_cart" FOREIGN KEY ("cart_id")
          REFERENCES "billing_carts" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_billing_cart_items_article" FOREIGN KEY ("article_id")
          REFERENCES "billing_inventory_articles" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_billing_cart_items_plan" FOREIGN KEY ("plan_id")
          REFERENCES "billing_service_plans" ("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_billing_cart_items_kind" CHECK (
          ("kind" = 'article' AND "article_id" IS NOT NULL AND "quantity" IS NOT NULL AND "plan_id" IS NULL)
          OR ("kind" = 'plan' AND "plan_id" IS NOT NULL AND "article_id" IS NULL AND "quantity" IS NULL)
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_cart_items_cart" ON "billing_cart_items" ("cart_id")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_cart_items_cart_article"
        ON "billing_cart_items" ("cart_id", "article_id") WHERE "article_id" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_checkouts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "cart_revision" int NOT NULL,
        "legal_accepted_at" timestamp NOT NULL,
        "terms_url" varchar(2048) NULL,
        "privacy_url" varchar(2048) NULL,
        "article_order_id" uuid NULL,
        "subscription_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "components" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "created_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_checkouts" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_checkouts_user" ON "billing_checkouts" ("tenant_id", "user_id")
    `);

    // Promotions: plan scope (null list = all plans before), article scope, percentage type.
    await queryRunner.query(
      `ALTER TABLE "billing_promotions" ADD COLUMN IF NOT EXISTS "plan_scope" varchar(16) NOT NULL DEFAULT 'all'`,
    );
    await queryRunner.query(`
      UPDATE "billing_promotions" SET "plan_scope" = 'selected'
        WHERE "applicable_plan_ids" IS NOT NULL
          AND jsonb_typeof("applicable_plan_ids") = 'array'
          AND jsonb_array_length("applicable_plan_ids") > 0
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_promotions" ADD COLUMN IF NOT EXISTS "article_scope" varchar(16) NOT NULL DEFAULT 'none'`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_promotions" ADD COLUMN IF NOT EXISTS "applicable_article_ids" jsonb NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_promotions" DROP CONSTRAINT IF EXISTS "CHK_billing_promotions_scopes"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_promotions" ADD CONSTRAINT "CHK_billing_promotions_scopes" CHECK (
        "plan_scope" IN ('all', 'selected', 'none') AND "article_scope" IN ('all', 'selected', 'none')
      )
    `);
    await queryRunner.query(`ALTER TYPE "promotion_advantage_type_enum" ADD VALUE IF NOT EXISTS 'percentage'`);

    // Redemptions: a subscription OR an article order.
    await queryRunner.query(`ALTER TABLE "billing_promotion_redemptions" ALTER COLUMN "subscription_id" DROP NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "billing_promotion_redemptions" ADD COLUMN IF NOT EXISTS "article_order_id" uuid NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_promotion_redemptions" ADD COLUMN IF NOT EXISTS "article_ids" jsonb NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_promotion_redemptions" DROP CONSTRAINT IF EXISTS "fk_billing_promotion_redemptions_article_order"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_promotion_redemptions" ADD CONSTRAINT "fk_billing_promotion_redemptions_article_order"
        FOREIGN KEY ("article_order_id") REFERENCES "billing_article_orders" ("id") ON DELETE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_promotion_redemptions" DROP CONSTRAINT IF EXISTS "CHK_billing_promotion_redemptions_target"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_promotion_redemptions" ADD CONSTRAINT "CHK_billing_promotion_redemptions_target"
        CHECK (num_nonnulls("subscription_id", "article_order_id") = 1)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_promotion_redemptions_article_order"
        ON "billing_promotion_redemptions" ("article_order_id") WHERE "article_order_id" IS NOT NULL
    `);
  }

  /**
   * Rollback limit: redemptions of article orders are deleted, which fails (RESTRICT) once such a discount was
   * invoiced (billing_invoice_promotion_applications). The transaction then rolls back unchanged; resolve those
   * invoices first. The 'percentage' enum value cannot be removed in PostgreSQL and stays.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_promotion_redemptions_article_order"`);
    await queryRunner.query(`
      ALTER TABLE "billing_promotion_redemptions" DROP CONSTRAINT IF EXISTS "CHK_billing_promotion_redemptions_target"
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_promotion_redemptions" DROP CONSTRAINT IF EXISTS "fk_billing_promotion_redemptions_article_order"
    `);
    // Article order redemptions cannot exist without the column; subscription ones stay.
    await queryRunner.query(`DELETE FROM "billing_promotion_redemptions" WHERE "subscription_id" IS NULL`);
    await queryRunner.query(`ALTER TABLE "billing_promotion_redemptions" DROP COLUMN IF EXISTS "article_ids"`);
    await queryRunner.query(`ALTER TABLE "billing_promotion_redemptions" DROP COLUMN IF EXISTS "article_order_id"`);
    await queryRunner.query(`ALTER TABLE "billing_promotion_redemptions" ALTER COLUMN "subscription_id" SET NOT NULL`);
    // Enum values cannot be dropped in PostgreSQL: 'percentage' stays in the type (unused after rollback).
    await queryRunner.query(
      `ALTER TABLE "billing_promotions" DROP CONSTRAINT IF EXISTS "CHK_billing_promotions_scopes"`,
    );
    await queryRunner.query(`ALTER TABLE "billing_promotions" DROP COLUMN IF EXISTS "applicable_article_ids"`);
    await queryRunner.query(`ALTER TABLE "billing_promotions" DROP COLUMN IF EXISTS "article_scope"`);
    await queryRunner.query(`ALTER TABLE "billing_promotions" DROP COLUMN IF EXISTS "plan_scope"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_checkouts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cart_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_carts"`);
  }
}
