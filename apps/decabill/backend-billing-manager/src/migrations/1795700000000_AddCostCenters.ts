import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Cost accounting (cost centers / Kostenstellen) for internal controlling.
 *
 * - `billing_cost_centers`: per-tenant master data (number unique per tenant, optional parent, one tenant default).
 * - `billing_cost_center_assignments`: default cost center of service plans, addons, projects, inventory articles and
 *   suppliers (defaults chain).
 * - `billing_cost_center_budgets`: yearly income / expense plan per cost center.
 * - `billing_cost_center_bookings`: the cost center ledger (signed net amounts per cost center, null = unassigned),
 *   always in the functional currency; foreign-currency documents keep their original amount, currency and rate.
 * - `billing_cost_center_source_states`: idempotency markers of booked document events (catch-up / rebuild).
 * - `billing_cost_center_allocation_keys` / `_runs`: allocation keys (Umlagen) and their monthly runs.
 * - Invoice / supplier invoice lines get an explicit `cost_center_id`; invoice lines remember the billed
 *   `service_plan_id` / `addon_id` (accumulated invoices span several subscriptions).
 *
 * All new tables carry the tenant explicitly (the catch-up job runs without request context).
 */
export class AddCostCenters1795700000000 implements MigrationInterface {
  name = 'AddCostCenters1795700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cost_centers" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "number" character varying(32) NOT NULL,
        "name" character varying(120) NOT NULL,
        "description" text NULL,
        "kind" character varying(16) NOT NULL DEFAULT 'primary',
        "parent_id" uuid NULL,
        "responsible" character varying(120) NULL,
        "is_default" boolean NOT NULL DEFAULT false,
        "active" boolean NOT NULL DEFAULT true,
        "valid_from" date NULL,
        "valid_to" date NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_cost_centers" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_cost_centers_parent" FOREIGN KEY ("parent_id")
          REFERENCES "billing_cost_centers"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_cost_centers_tenant_number" ON "billing_cost_centers" ("tenant_id", "number")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_cost_centers_tenant_default" ON "billing_cost_centers" ("tenant_id") WHERE "is_default"`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cost_center_assignments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "target_type" character varying(24) NOT NULL,
        "target_id" uuid NOT NULL,
        "cost_center_id" uuid NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_cost_center_assignments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_cost_center_assignments_center" FOREIGN KEY ("cost_center_id")
          REFERENCES "billing_cost_centers"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_cost_center_assignments_target" ON "billing_cost_center_assignments" ("target_type", "target_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_cost_center_assignments_center" ON "billing_cost_center_assignments" ("cost_center_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cost_center_budgets" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "cost_center_id" uuid NOT NULL,
        "year" integer NOT NULL,
        "income_budget" numeric(14,2) NOT NULL DEFAULT 0,
        "expense_budget" numeric(14,2) NOT NULL DEFAULT 0,
        "currency" character varying(3) NOT NULL DEFAULT 'EUR',
        "note" character varying(500) NULL,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_cost_center_budgets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_cost_center_budgets_center" FOREIGN KEY ("cost_center_id")
          REFERENCES "billing_cost_centers"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_cost_center_budgets_center_year" ON "billing_cost_center_budgets" ("cost_center_id", "year")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cost_center_bookings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "cost_center_id" uuid NULL,
        "booking_date" date NOT NULL,
        "direction" character varying(8) NOT NULL,
        "amount" numeric(14,2) NOT NULL,
        "currency" character varying(3) NOT NULL DEFAULT 'EUR',
        "original_amount" numeric(14,2) NULL,
        "original_currency" character varying(10) NULL,
        "fx_rate" numeric(18,8) NULL,
        "fx_rate_date" date NULL,
        "source_type" character varying(32) NOT NULL,
        "source_id" character varying(64) NOT NULL,
        "source_line_id" character varying(64) NULL,
        "source_event" character varying(32) NOT NULL,
        "origin" character varying(24) NOT NULL,
        "document_number" character varying(64) NULL,
        "description" character varying(255) NOT NULL DEFAULT '',
        "counterparty_type" character varying(16) NULL,
        "counterparty_id" uuid NULL,
        "group_id" uuid NULL,
        "allocation_run_id" uuid NULL,
        "reversal_of_group_id" uuid NULL,
        "reversed" boolean NOT NULL DEFAULT false,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_cost_center_bookings" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_cost_center_bookings_center" FOREIGN KEY ("cost_center_id")
          REFERENCES "billing_cost_centers"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_cost_center_bookings_tenant_date" ON "billing_cost_center_bookings" ("tenant_id", "booking_date")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_cost_center_bookings_center_date" ON "billing_cost_center_bookings" ("cost_center_id", "booking_date")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_cost_center_bookings_source" ON "billing_cost_center_bookings" ("source_type", "source_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_cost_center_bookings_group" ON "billing_cost_center_bookings" ("group_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cost_center_source_states" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "source_type" character varying(32) NOT NULL,
        "source_id" character varying(64) NOT NULL,
        "source_event" character varying(32) NOT NULL,
        "booking_date" date NOT NULL,
        "processed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_billing_cost_center_source_states" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_cost_center_source_states_key" ON "billing_cost_center_source_states" ("source_type", "source_id", "source_event")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_cost_center_source_states_tenant_date" ON "billing_cost_center_source_states" ("tenant_id", "booking_date")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cost_center_allocation_keys" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "name" character varying(120) NOT NULL,
        "description" character varying(500) NULL,
        "source_cost_center_id" uuid NOT NULL,
        "shares" jsonb NOT NULL DEFAULT '[]',
        "active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_cost_center_allocation_keys" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_cost_center_allocation_keys_source" FOREIGN KEY ("source_cost_center_id")
          REFERENCES "billing_cost_centers"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_cost_center_allocation_runs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "key_id" uuid NOT NULL,
        "period" character varying(7) NOT NULL,
        "base_amount" numeric(14,2) NOT NULL,
        "status" character varying(12) NOT NULL,
        "trigger" character varying(12) NOT NULL,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "reversed_at" TIMESTAMPTZ NULL,
        CONSTRAINT "PK_billing_cost_center_allocation_runs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_cost_center_allocation_runs_key" FOREIGN KEY ("key_id")
          REFERENCES "billing_cost_center_allocation_keys"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_cost_center_allocation_runs_key" ON "billing_cost_center_allocation_runs" ("key_id", "period")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_cost_center_allocation_runs_booked" ON "billing_cost_center_allocation_runs" ("key_id", "period") WHERE "status" = 'booked'`,
    );

    await queryRunner.query(
      `ALTER TABLE "billing_invoice_line_items" ADD COLUMN IF NOT EXISTS "service_plan_id" uuid NULL`,
    );
    await queryRunner.query(`ALTER TABLE "billing_invoice_line_items" ADD COLUMN IF NOT EXISTS "addon_id" uuid NULL`);
    await queryRunner.query(
      `ALTER TABLE "billing_invoice_line_items" ADD COLUMN IF NOT EXISTS "cost_center_id" uuid NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_supplier_invoice_line_items" ADD COLUMN IF NOT EXISTS "cost_center_id" uuid NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_supplier_invoice_line_items" DROP COLUMN IF EXISTS "cost_center_id"`);
    await queryRunner.query(`ALTER TABLE "billing_invoice_line_items" DROP COLUMN IF EXISTS "cost_center_id"`);
    await queryRunner.query(`ALTER TABLE "billing_invoice_line_items" DROP COLUMN IF EXISTS "addon_id"`);
    await queryRunner.query(`ALTER TABLE "billing_invoice_line_items" DROP COLUMN IF EXISTS "service_plan_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cost_center_allocation_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cost_center_allocation_keys"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cost_center_source_states"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cost_center_bookings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cost_center_budgets"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cost_center_assignments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_cost_centers"`);
  }
}
