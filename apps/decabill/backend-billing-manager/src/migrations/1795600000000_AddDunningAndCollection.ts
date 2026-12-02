import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Dunning, collection handover and service suspension.
 *
 * - `billing_dunning_levels`: per-tenant dunning levels (built-in defaults apply while a tenant has none).
 * - `billing_dunning_cases`: one case per overdue invoice (level, deadlines, default interest / charge snapshot,
 *   pause and service-suspension state). `billing_invoices.dunning_level` / `dunning_status` / `collection_case_id`
 *   mirror the case for list filters; `InvoiceStatus` stays derived from settlements.
 * - `billing_dunning_notices`: issued notices (numbered PDF documents, delivered like invoices).
 * - `billing_collection_cases` / `billing_collection_case_events`: invoices handed over to a collection provider and
 *   what happened to them (payouts, commission, outcome). Provider callbacks resolve cases by (provider, external_id).
 * - `billing_dunning_number_sequences`: DUN / COL numbers per number scope and year.
 * - Subscription items carry their suspension (admin or dunning) and the provider state to restore.
 * - Customer profiles can be excluded from dunning (`dunning_blocked`).
 *
 * All new tables carry the tenant explicitly (jobs and provider callbacks run without request context).
 */
export class AddDunningAndCollection1795600000000 implements MigrationInterface {
  name = 'AddDunningAndCollection1795600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_items" ADD COLUMN IF NOT EXISTS "suspended_at" TIMESTAMPTZ NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_items" ADD COLUMN IF NOT EXISTS "suspension_source" varchar(16) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_items" ADD COLUMN IF NOT EXISTS "suspension_reason" varchar(500) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_items" ADD COLUMN IF NOT EXISTS "suspended_by_user_id" uuid NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_items" ADD COLUMN IF NOT EXISTS "suspension_state" jsonb NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_customer_profiles" ADD COLUMN IF NOT EXISTS "dunning_blocked" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_invoices" ADD COLUMN IF NOT EXISTS "dunning_level" int NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_invoices" ADD COLUMN IF NOT EXISTS "dunning_status" varchar(16) NULL`,
    );
    await queryRunner.query(`ALTER TABLE "billing_invoices" ADD COLUMN IF NOT EXISTS "collection_case_id" uuid NULL`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_invoices_dunning_status" ON "billing_invoices" ("dunning_status")
       WHERE "dunning_status" IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dunning_levels" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "level" int NOT NULL,
        "name" varchar(100) NOT NULL,
        "days_after_previous" int NOT NULL,
        "payment_deadline_days" int NOT NULL,
        "cost_reimbursement" decimal(12,4) NOT NULL DEFAULT 0,
        "intro_text" text NULL,
        "closing_text" text NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_dunning_levels" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_dunning_levels_level" CHECK ("level" BETWEEN 1 AND 9),
        CONSTRAINT "CHK_billing_dunning_levels_cost" CHECK ("cost_reimbursement" >= 0 AND ("level" > 1 OR "cost_reimbursement" = 0))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_dunning_levels_tenant_level" ON "billing_dunning_levels" ("tenant_id", "level")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dunning_cases" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "invoice_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "status" varchar(16) NOT NULL,
        "level" int NOT NULL DEFAULT 0,
        "next_action_on" date NULL,
        "default_since" date NULL,
        "paused_until" date NULL,
        "pause_reason" varchar(500) NULL,
        "customer_type" varchar(16) NULL,
        "interest_rule" varchar(24) NULL,
        "interest_fixed_rate" decimal(8,4) NULL,
        "currency" varchar(10) NOT NULL,
        "interest_accrued" decimal(12,4) NOT NULL DEFAULT 0,
        "interest_accrued_until" date NULL,
        "fees_total" decimal(12,4) NOT NULL DEFAULT 0,
        "flat_fee_applied" boolean NOT NULL DEFAULT false,
        "charges_collected" decimal(12,4) NOT NULL DEFAULT 0,
        "charges_waived" decimal(12,4) NOT NULL DEFAULT 0,
        "charges_waived_at" TIMESTAMPTZ NULL,
        "services_suspended_at" TIMESTAMPTZ NULL,
        "collection_case_id" uuid NULL,
        "closed_at" TIMESTAMPTZ NULL,
        "close_reason" varchar(32) NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_dunning_cases" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_dunning_cases_invoice" FOREIGN KEY ("invoice_id") REFERENCES "billing_invoices" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_dunning_cases_invoice" ON "billing_dunning_cases" ("invoice_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_dunning_cases_tenant_status" ON "billing_dunning_cases" ("tenant_id", "status", "next_action_on")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_dunning_cases_user" ON "billing_dunning_cases" ("user_id", "status")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dunning_notices" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "case_id" uuid NOT NULL,
        "invoice_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "level" int NOT NULL,
        "level_name" varchar(100) NOT NULL,
        "number" varchar(64) NOT NULL,
        "number_scope" varchar(64) NOT NULL,
        "notice_date" date NOT NULL,
        "deadline" date NOT NULL,
        "currency" varchar(10) NOT NULL,
        "principal_due" decimal(12,4) NOT NULL,
        "interest_amount" decimal(12,4) NOT NULL DEFAULT 0,
        "fees_amount" decimal(12,4) NOT NULL DEFAULT 0,
        "flat_fee_amount" decimal(12,4) NOT NULL DEFAULT 0,
        "charges_open" decimal(12,4) NOT NULL DEFAULT 0,
        "total_due" decimal(12,4) NOT NULL,
        "interest_details" jsonb NULL,
        "intro_text" text NULL,
        "closing_text" text NULL,
        "pdf_storage_key" varchar(512) NULL,
        "sent_at" TIMESTAMP NULL,
        "sent_via" varchar(16) NULL,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_dunning_notices" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_dunning_notices_case" FOREIGN KEY ("case_id") REFERENCES "billing_dunning_cases" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_dunning_notices_number" ON "billing_dunning_notices" ("number_scope", "number")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_dunning_notices_case_level" ON "billing_dunning_notices" ("case_id", "level")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_dunning_notices_invoice" ON "billing_dunning_notices" ("invoice_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_dunning_notices_tenant_created" ON "billing_dunning_notices" ("tenant_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_collection_cases" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "invoice_id" uuid NOT NULL,
        "dunning_case_id" uuid NULL,
        "user_id" uuid NOT NULL,
        "number" varchar(64) NOT NULL,
        "number_scope" varchar(64) NOT NULL,
        "provider" varchar(64) NOT NULL,
        "external_id" varchar(255) NULL,
        "status" varchar(16) NOT NULL,
        "outcome" varchar(24) NULL,
        "status_reason" varchar(500) NULL,
        "currency" varchar(10) NOT NULL,
        "principal_amount" decimal(12,4) NOT NULL,
        "charges_amount" decimal(12,4) NOT NULL DEFAULT 0,
        "recovered_amount" decimal(12,4) NOT NULL DEFAULT 0,
        "commission_amount" decimal(12,4) NOT NULL DEFAULT 0,
        "case_file_storage_key" varchar(512) NULL,
        "case_data_storage_key" varchar(512) NULL,
        "agency_name" varchar(255) NULL,
        "agency_email" varchar(255) NULL,
        "sent_to_agency_at" TIMESTAMPTZ NULL,
        "handed_over_at" TIMESTAMPTZ NOT NULL,
        "handed_over_by_user_id" uuid NULL,
        "closed_at" TIMESTAMPTZ NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_collection_cases" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_collection_cases_invoice" FOREIGN KEY ("invoice_id") REFERENCES "billing_invoices" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_collection_cases_number" ON "billing_collection_cases" ("number_scope", "number")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_collection_cases_provider_external"
       ON "billing_collection_cases" ("tenant_id", "provider", "external_id") WHERE "external_id" IS NOT NULL`,
    );
    // At most one open collection case per invoice.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_collection_cases_open_invoice"
       ON "billing_collection_cases" ("invoice_id") WHERE "status" <> 'closed'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_collection_cases_tenant_status" ON "billing_collection_cases" ("tenant_id", "status")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_collection_case_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "case_id" uuid NOT NULL,
        "type" varchar(24) NOT NULL,
        "amount" decimal(12,4) NULL,
        "commission" decimal(12,4) NULL,
        "occurred_at" TIMESTAMPTZ NOT NULL,
        "settlement_id" uuid NULL,
        "external_ref" varchar(255) NULL,
        "note" varchar(500) NULL,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_collection_case_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_collection_case_events_case" FOREIGN KEY ("case_id") REFERENCES "billing_collection_cases" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_collection_case_events_case" ON "billing_collection_case_events" ("case_id", "occurred_at")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_billing_collection_case_events_ref"
       ON "billing_collection_case_events" ("case_id", "external_ref") WHERE "external_ref" IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dunning_number_sequences" (
        "scope_key" varchar(64) NOT NULL,
        "kind" varchar(16) NOT NULL,
        "year" int NOT NULL,
        "last_value" int NOT NULL DEFAULT 0,
        CONSTRAINT "PK_billing_dunning_number_sequences" PRIMARY KEY ("scope_key", "kind", "year")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dunning_number_sequences"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_collection_case_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_collection_cases"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dunning_notices"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dunning_cases"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dunning_levels"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_billing_invoices_dunning_status"`);
    await queryRunner.query(`ALTER TABLE "billing_invoices" DROP COLUMN IF EXISTS "collection_case_id"`);
    await queryRunner.query(`ALTER TABLE "billing_invoices" DROP COLUMN IF EXISTS "dunning_status"`);
    await queryRunner.query(`ALTER TABLE "billing_invoices" DROP COLUMN IF EXISTS "dunning_level"`);
    await queryRunner.query(`ALTER TABLE "billing_customer_profiles" DROP COLUMN IF EXISTS "dunning_blocked"`);
    await queryRunner.query(`ALTER TABLE "billing_subscription_items" DROP COLUMN IF EXISTS "suspension_state"`);
    await queryRunner.query(`ALTER TABLE "billing_subscription_items" DROP COLUMN IF EXISTS "suspended_by_user_id"`);
    await queryRunner.query(`ALTER TABLE "billing_subscription_items" DROP COLUMN IF EXISTS "suspension_reason"`);
    await queryRunner.query(`ALTER TABLE "billing_subscription_items" DROP COLUMN IF EXISTS "suspension_source"`);
    await queryRunner.query(`ALTER TABLE "billing_subscription_items" DROP COLUMN IF EXISTS "suspended_at"`);
  }
}
