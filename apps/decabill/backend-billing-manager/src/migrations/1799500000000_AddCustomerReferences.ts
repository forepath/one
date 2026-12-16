import { MigrationInterface, QueryRunner } from 'typeorm';

/** Business documents that carry a snapshot of the customer's references. */
const SNAPSHOT_TABLES = [
  'billing_offers',
  'billing_carts',
  'billing_article_orders',
  'billing_backorders',
  'billing_subscriptions',
  'billing_projects',
  'billing_open_positions',
  'billing_invoices',
];

/**
 * Customer references ("your reference") and reference documents.
 *
 * - `billing_customer_references`: registry of a customer's references (kind `order` / `contract` / `project` /
 *   `buyer`, value unique per customer and kind, case-insensitive), with order date, validity and label. Created
 *   explicitly or implicitly when a document carries a new reference.
 * - `billing_reference_documents`: uploaded files backing a reference (signed purchase order, order e-document) or a
 *   supplier invoice (supporting documents); signed file registry scope `reference/documents`.
 * - Snapshot columns on offers (and their order confirmation), carts, article orders, backorders, subscriptions,
 *   projects, open positions and invoices: `customer_order_reference` (BT-13), `customer_order_date`, `customer_contract_reference`
 *   (BT-12), `customer_project_reference` (BT-11) and `buyer_reference` (BT-10 override of the profile value). Null on
 *   existing rows: documents without a reference keep the subscription / document number as order reference.
 * - `billing_offers.customer_reference_required`: acceptance needs an order reference.
 * - `billing_customer_profiles.standing_order_reference` / `order_reference_required`: default order reference and
 *   "no order without reference" of a customer.
 * - Supplier side: `billing_supplier_invoices.our_order_reference` / `our_order_date` / `buyer_reference`,
 *   `billing_supplier_profiles.our_customer_number`.
 * - `billing_accounting_journal_entries.external_reference`: reference exported to DATEV as document info.
 */
export class AddCustomerReferences1799500000000 implements MigrationInterface {
  name = 'AddCustomerReferences1799500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_customer_references" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" varchar(64) NOT NULL,
        "user_id" uuid NOT NULL,
        "kind" varchar(16) NOT NULL,
        "value" varchar(64) NOT NULL,
        "issued_on" date NULL,
        "valid_until" date NULL,
        "label" varchar(255) NULL,
        "created_by_user_id" uuid NULL,
        "created_by_admin" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_customer_references" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_customer_references_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_customer_references_user" ON "billing_customer_references" ("tenant_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_customer_references_value"
       ON "billing_customer_references" ("tenant_id", "user_id", "kind", lower("value"))`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_reference_documents" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" varchar(64) NOT NULL,
        "owner_type" varchar(24) NOT NULL,
        "owner_id" uuid NOT NULL,
        "user_id" uuid NULL,
        "stored_file_id" uuid NULL,
        "storage_key" varchar(512) NOT NULL,
        "file_name" varchar(255) NOT NULL,
        "content_type" varchar(128) NOT NULL,
        "byte_size" bigint NOT NULL,
        "caption" varchar(255) NULL,
        "created_by_user_id" uuid NULL,
        "uploaded_by_admin" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_reference_documents" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_reference_documents_owner" ON "billing_reference_documents" ("owner_type", "owner_id")`,
    );

    for (const table of SNAPSHOT_TABLES) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "customer_order_reference" varchar(64) NULL`,
      );
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "customer_order_date" date NULL`);
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "customer_contract_reference" varchar(64) NULL`,
      );
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "customer_project_reference" varchar(64) NULL`,
      );
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "buyer_reference" varchar(64) NULL`);
    }

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_invoices_customer_order_reference"
       ON "billing_invoices" ("user_id", lower("customer_order_reference")) WHERE "customer_order_reference" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_offers" ADD COLUMN IF NOT EXISTS "customer_reference_required" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_customer_profiles" ADD COLUMN IF NOT EXISTS "standing_order_reference" varchar(64) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_customer_profiles" ADD COLUMN IF NOT EXISTS "order_reference_required" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_supplier_invoices" ADD COLUMN IF NOT EXISTS "our_order_reference" varchar(64) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_supplier_invoices" ADD COLUMN IF NOT EXISTS "our_order_date" date NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_supplier_invoices" ADD COLUMN IF NOT EXISTS "buyer_reference" varchar(64) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_supplier_profiles" ADD COLUMN IF NOT EXISTS "our_customer_number" varchar(64) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_accounting_journal_entries" ADD COLUMN IF NOT EXISTS "external_reference" varchar(64) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_accounting_journal_entries" DROP COLUMN IF EXISTS "external_reference"`,
    );
    await queryRunner.query(`ALTER TABLE "billing_supplier_profiles" DROP COLUMN IF EXISTS "our_customer_number"`);
    await queryRunner.query(`ALTER TABLE "billing_supplier_invoices" DROP COLUMN IF EXISTS "buyer_reference"`);
    await queryRunner.query(`ALTER TABLE "billing_supplier_invoices" DROP COLUMN IF EXISTS "our_order_date"`);
    await queryRunner.query(`ALTER TABLE "billing_supplier_invoices" DROP COLUMN IF EXISTS "our_order_reference"`);
    await queryRunner.query(`ALTER TABLE "billing_customer_profiles" DROP COLUMN IF EXISTS "order_reference_required"`);
    await queryRunner.query(`ALTER TABLE "billing_customer_profiles" DROP COLUMN IF EXISTS "standing_order_reference"`);
    await queryRunner.query(`ALTER TABLE "billing_offers" DROP COLUMN IF EXISTS "customer_reference_required"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_billing_invoices_customer_order_reference"`);

    for (const table of [...SNAPSHOT_TABLES].reverse()) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "buyer_reference"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "customer_project_reference"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "customer_contract_reference"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "customer_order_date"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "customer_order_reference"`);
    }

    await queryRunner.query(`DROP TABLE IF EXISTS "billing_reference_documents"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_customer_references"`);
  }
}
