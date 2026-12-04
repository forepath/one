import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Fleet management: vehicles, a tax-compliant logbook (Fahrtenbuch), billable project travel, fuel / charging
 * entries, maintenance and inspections, driver licence checks and accident management.
 *
 * - `billing_vehicles`: per-tenant master data (VIN unique per tenant, internal `VEH-` number), optional links to a
 *   fixed asset of the accounting register and to an inventory warehouse (vehicle stock).
 * - `billing_vehicle_trips`: logbook entries (sequence per vehicle, odometer readings, locations, purpose, project);
 *   `editable_until` freezes the entry, later corrections are kept as `billing_vehicle_trip_revisions`.
 * - `billing_vehicle_positions`: recorded tracks (GPX import, telematics); never stored for private trips.
 * - `billing_vehicle_fuel_entries`: refuelling / charging; book expenses (cost centers, journal) unless covered by a
 *   supplier invoice.
 * - `billing_vehicle_maintenance_items` / `_records`: due dates (by date and / or odometer) and performed work.
 * - `billing_vehicle_licence_checks`: periodic driving licence checks of drivers.
 * - `billing_vehicle_accidents` / `billing_vehicle_attachments`: accident records with photos and documents.
 * - `billing_geocode_cache`: cached geocoding answers (OpenStreetMap Nominatim usage policy).
 * - Projects get optional travel prices; supplier invoice lines an optional vehicle.
 *
 * All new tables carry the tenant explicitly (jobs and the cost center catch-up run without request context).
 */
export class AddVehicles1796000000000 implements MigrationInterface {
  name = 'AddVehicles1796000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicles" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "vehicle_number" character varying(32) NOT NULL,
        "number_scope" character varying(64) NOT NULL,
        "license_plate" character varying(20) NOT NULL,
        "vin" character varying(17) NULL,
        "type" character varying(16) NOT NULL DEFAULT 'car',
        "category" character varying(8) NULL,
        "make" character varying(64) NULL,
        "model" character varying(64) NULL,
        "variant" character varying(128) NULL,
        "color" character varying(32) NULL,
        "model_year" integer NULL,
        "first_registration_on" date NULL,
        "fuel_type" character varying(16) NOT NULL DEFAULT 'diesel',
        "tank_capacity_l" numeric(8,2) NULL,
        "battery_capacity_kwh" numeric(8,2) NULL,
        "seats" integer NULL,
        "gross_weight_kg" integer NULL,
        "co2_g_km" integer NULL,
        "list_price_gross" numeric(12,2) NULL,
        "currency" character varying(10) NOT NULL DEFAULT 'EUR',
        "ownership" character varying(16) NOT NULL DEFAULT 'owned',
        "acquired_on" date NULL,
        "disposed_on" date NULL,
        "status" character varying(16) NOT NULL DEFAULT 'active',
        "initial_odometer_km" integer NOT NULL DEFAULT 0,
        "odometer_km" integer NOT NULL DEFAULT 0,
        "odometer_read_at" TIMESTAMP WITH TIME ZONE NULL,
        "default_driver_user_id" uuid NULL,
        "default_driver_name" character varying(255) NULL,
        "fixed_asset_id" uuid NULL,
        "inventory_warehouse_id" uuid NULL,
        "insurer" character varying(255) NULL,
        "insurance_policy_number" character varying(64) NULL,
        "expense_account_number" character varying(16) NULL,
        "notes" text NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicles" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_billing_vehicles_odometer" CHECK ("odometer_km" >= 0 AND "initial_odometer_km" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_vehicles_number" ON "billing_vehicles" ("number_scope", "vehicle_number")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_vehicles_tenant_vin" ON "billing_vehicles" ("tenant_id", "vin") WHERE "vin" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicles_tenant_plate" ON "billing_vehicles" ("tenant_id", "license_plate")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_trips" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "vehicle_id" uuid NOT NULL,
        "sequence" integer NOT NULL,
        "trip_type" character varying(16) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'complete',
        "source" character varying(16) NOT NULL DEFAULT 'manual',
        "driver_user_id" uuid NULL,
        "driver_name" character varying(255) NULL,
        "started_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "ended_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "start_odometer_km" integer NOT NULL,
        "end_odometer_km" integer NOT NULL,
        "start_address" character varying(512) NULL,
        "start_lat" numeric(9,6) NULL,
        "start_lon" numeric(9,6) NULL,
        "end_address" character varying(512) NULL,
        "end_lat" numeric(9,6) NULL,
        "end_lon" numeric(9,6) NULL,
        "waypoints" jsonb NULL,
        "route" text NULL,
        "purpose" character varying(512) NULL,
        "business_partner" character varying(255) NULL,
        "notes" text NULL,
        "project_id" uuid NULL,
        "billable" boolean NOT NULL DEFAULT true,
        "invoice_id" uuid NULL,
        "billed_at" TIMESTAMP WITH TIME ZONE NULL,
        "billed_km_rate_net" numeric(12,4) NULL,
        "billed_hour_rate_net" numeric(12,4) NULL,
        "billed_amount_net" numeric(12,2) NULL,
        "track_distance_m" integer NULL,
        "track_point_count" integer NOT NULL DEFAULT 0,
        "revision" integer NOT NULL DEFAULT 1,
        "editable_until" TIMESTAMP WITH TIME ZONE NOT NULL,
        "voided_at" TIMESTAMP WITH TIME ZONE NULL,
        "void_reason" character varying(512) NULL,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_trips" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_vehicle_trips_vehicle" FOREIGN KEY ("vehicle_id")
          REFERENCES "billing_vehicles"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_billing_vehicle_trips_project" FOREIGN KEY ("project_id")
          REFERENCES "billing_projects"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_billing_vehicle_trips_invoice" FOREIGN KEY ("invoice_id")
          REFERENCES "billing_invoices"("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_billing_vehicle_trips_odometer" CHECK ("end_odometer_km" >= "start_odometer_km" AND "start_odometer_km" >= 0),
        CONSTRAINT "CHK_billing_vehicle_trips_period" CHECK ("ended_at" >= "started_at")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_vehicle_trips_sequence" ON "billing_vehicle_trips" ("vehicle_id", "sequence")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_trips_vehicle_start" ON "billing_vehicle_trips" ("vehicle_id", "started_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_trips_tenant_start" ON "billing_vehicle_trips" ("tenant_id", "started_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_trips_project_unbilled" ON "billing_vehicle_trips" ("project_id") WHERE "billed_at" IS NULL AND "voided_at" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_trips_invoice" ON "billing_vehicle_trips" ("invoice_id") WHERE "invoice_id" IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_trip_revisions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "trip_id" uuid NOT NULL,
        "revision" integer NOT NULL,
        "snapshot" jsonb NOT NULL,
        "changed_fields" text NOT NULL,
        "reason" character varying(512) NULL,
        "after_lock" boolean NOT NULL DEFAULT false,
        "changed_by_user_id" uuid NULL,
        "changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_trip_revisions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_vehicle_trip_revisions_trip" FOREIGN KEY ("trip_id")
          REFERENCES "billing_vehicle_trips"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_vehicle_trip_revisions" ON "billing_vehicle_trip_revisions" ("trip_id", "revision")`,
    );
    // Logbook revisions are evidence: never changed or removed (only together with their trip, which cannot be
    // deleted either while the vehicle exists).
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION billing_vehicle_trip_revisions_immutable() RETURNS trigger
      LANGUAGE plpgsql AS $fn$
      BEGIN
        RAISE EXCEPTION 'Logbook revisions are append-only';
      END
      $fn$
    `);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_billing_vehicle_trip_revisions_immutable" ON "billing_vehicle_trip_revisions"`,
    );
    await queryRunner.query(`
      CREATE TRIGGER "trg_billing_vehicle_trip_revisions_immutable"
      BEFORE UPDATE ON "billing_vehicle_trip_revisions"
      FOR EACH ROW EXECUTE FUNCTION billing_vehicle_trip_revisions_immutable()
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_positions" (
        "id" bigserial NOT NULL,
        "tenant_id" character varying(64) NOT NULL,
        "vehicle_id" uuid NOT NULL,
        "trip_id" uuid NULL,
        "recorded_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "lat" numeric(9,6) NOT NULL,
        "lon" numeric(9,6) NOT NULL,
        "speed_kmh" numeric(6,1) NULL,
        "heading" integer NULL,
        "odometer_km" numeric(10,1) NULL,
        "source" character varying(16) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_positions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_vehicle_positions_vehicle" FOREIGN KEY ("vehicle_id")
          REFERENCES "billing_vehicles"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_vehicle_positions_trip" FOREIGN KEY ("trip_id")
          REFERENCES "billing_vehicle_trips"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_vehicle_positions_time" ON "billing_vehicle_positions" ("vehicle_id", "recorded_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_positions_trip" ON "billing_vehicle_positions" ("trip_id", "recorded_at") WHERE "trip_id" IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_fuel_entries" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "vehicle_id" uuid NOT NULL,
        "entry_number" character varying(32) NOT NULL,
        "number_scope" character varying(64) NOT NULL,
        "kind" character varying(16) NOT NULL DEFAULT 'fuel',
        "energy_type" character varying(16) NOT NULL,
        "fueled_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "quantity" numeric(10,3) NOT NULL,
        "unit" character varying(8) NOT NULL,
        "odometer_km" integer NULL,
        "full_tank" boolean NOT NULL DEFAULT true,
        "amount_gross" numeric(12,2) NOT NULL,
        "vat_rate" numeric(5,2) NOT NULL DEFAULT 0,
        "amount_net" numeric(12,2) NOT NULL,
        "vat_amount" numeric(12,2) NOT NULL DEFAULT 0,
        "currency" character varying(10) NOT NULL DEFAULT 'EUR',
        "payment_method" character varying(24) NOT NULL DEFAULT 'bank',
        "station" character varying(255) NULL,
        "address" character varying(512) NULL,
        "lat" numeric(9,6) NULL,
        "lon" numeric(9,6) NULL,
        "driver_user_id" uuid NULL,
        "driver_name" character varying(255) NULL,
        "cost_center_id" uuid NULL,
        "supplier_invoice_id" uuid NULL,
        "notes" text NULL,
        "voided_at" TIMESTAMP WITH TIME ZONE NULL,
        "void_reason" character varying(512) NULL,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_fuel_entries" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_vehicle_fuel_entries_vehicle" FOREIGN KEY ("vehicle_id")
          REFERENCES "billing_vehicles"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_billing_vehicle_fuel_entries_supplier_invoice" FOREIGN KEY ("supplier_invoice_id")
          REFERENCES "billing_supplier_invoices"("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_billing_vehicle_fuel_entries_amounts" CHECK ("quantity" > 0 AND "amount_gross" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_vehicle_fuel_entries_number" ON "billing_vehicle_fuel_entries" ("number_scope", "entry_number")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_fuel_entries_vehicle" ON "billing_vehicle_fuel_entries" ("vehicle_id", "fueled_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_fuel_entries_tenant" ON "billing_vehicle_fuel_entries" ("tenant_id", "fueled_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_maintenance_items" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "vehicle_id" uuid NOT NULL,
        "kind" character varying(32) NOT NULL,
        "title" character varying(255) NOT NULL,
        "interval_months" integer NULL,
        "interval_km" integer NULL,
        "next_due_on" date NULL,
        "next_due_km" integer NULL,
        "lead_days" integer NOT NULL DEFAULT 30,
        "lead_km" integer NOT NULL DEFAULT 1000,
        "last_done_on" date NULL,
        "last_done_km" integer NULL,
        "active" boolean NOT NULL DEFAULT true,
        "notified_due_at" TIMESTAMP WITH TIME ZONE NULL,
        "notified_overdue_at" TIMESTAMP WITH TIME ZONE NULL,
        "notes" text NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_maintenance_items" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_vehicle_maintenance_items_vehicle" FOREIGN KEY ("vehicle_id")
          REFERENCES "billing_vehicles"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_maintenance_items_due" ON "billing_vehicle_maintenance_items" ("tenant_id", "next_due_on") WHERE "active"`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_maintenance_records" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "vehicle_id" uuid NOT NULL,
        "item_id" uuid NULL,
        "kind" character varying(32) NOT NULL,
        "title" character varying(255) NOT NULL,
        "performed_on" date NOT NULL,
        "odometer_km" integer NULL,
        "workshop" character varying(255) NULL,
        "result" character varying(32) NULL,
        "cost_net" numeric(12,2) NULL,
        "currency" character varying(10) NOT NULL DEFAULT 'EUR',
        "supplier_invoice_id" uuid NULL,
        "notes" text NULL,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_maintenance_records" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_vehicle_maintenance_records_vehicle" FOREIGN KEY ("vehicle_id")
          REFERENCES "billing_vehicles"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_vehicle_maintenance_records_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_vehicle_maintenance_items"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_billing_vehicle_maintenance_records_supplier_invoice" FOREIGN KEY ("supplier_invoice_id")
          REFERENCES "billing_supplier_invoices"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_maintenance_records_vehicle" ON "billing_vehicle_maintenance_records" ("vehicle_id", "performed_on")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_licence_checks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "driver_user_id" uuid NULL,
        "driver_name" character varying(255) NOT NULL,
        "driver_key" character varying(300) NOT NULL,
        "licence_number" character varying(64) NULL,
        "licence_classes" character varying(64) NULL,
        "issuing_country" character varying(2) NULL,
        "licence_expires_on" date NULL,
        "checked_on" date NOT NULL,
        "method" character varying(16) NOT NULL DEFAULT 'visual',
        "result" character varying(16) NOT NULL DEFAULT 'valid',
        "next_check_due" date NOT NULL,
        "checked_by_user_id" uuid NULL,
        "notified_due_at" TIMESTAMP WITH TIME ZONE NULL,
        "notes" text NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_licence_checks" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_licence_checks_driver" ON "billing_vehicle_licence_checks" ("tenant_id", "driver_key", "checked_on")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_accidents" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "vehicle_id" uuid NOT NULL,
        "accident_number" character varying(32) NOT NULL,
        "number_scope" character varying(64) NOT NULL,
        "occurred_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "address" character varying(512) NULL,
        "lat" numeric(9,6) NULL,
        "lon" numeric(9,6) NULL,
        "driver_user_id" uuid NULL,
        "driver_name" character varying(255) NULL,
        "trip_id" uuid NULL,
        "status" character varying(16) NOT NULL DEFAULT 'reported',
        "fault" character varying(16) NOT NULL DEFAULT 'unknown',
        "description" text NOT NULL,
        "circumstances" text NULL,
        "conditions" character varying(255) NULL,
        "odometer_km" integer NULL,
        "injuries" boolean NOT NULL DEFAULT false,
        "injuries_description" text NULL,
        "police_involved" boolean NOT NULL DEFAULT false,
        "police_report_number" character varying(64) NULL,
        "police_station" character varying(255) NULL,
        "vehicle_drivable" boolean NOT NULL DEFAULT true,
        "other_parties" jsonb NOT NULL DEFAULT '[]',
        "witnesses" jsonb NOT NULL DEFAULT '[]',
        "damage_description" text NULL,
        "estimated_damage" numeric(12,2) NULL,
        "repair_cost" numeric(12,2) NULL,
        "insurance_reimbursement" numeric(12,2) NULL,
        "deductible" numeric(12,2) NULL,
        "currency" character varying(10) NOT NULL DEFAULT 'EUR',
        "insurer" character varying(255) NULL,
        "insurance_claim_number" character varying(64) NULL,
        "closed_at" TIMESTAMP WITH TIME ZONE NULL,
        "notes" text NULL,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_accidents" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_vehicle_accidents_vehicle" FOREIGN KEY ("vehicle_id")
          REFERENCES "billing_vehicles"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_billing_vehicle_accidents_trip" FOREIGN KEY ("trip_id")
          REFERENCES "billing_vehicle_trips"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_vehicle_accidents_number" ON "billing_vehicle_accidents" ("number_scope", "accident_number")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_accidents_tenant" ON "billing_vehicle_accidents" ("tenant_id", "occurred_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_vehicle_attachments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" character varying(64) NOT NULL,
        "owner_type" character varying(24) NOT NULL,
        "owner_id" uuid NOT NULL,
        "stored_file_id" uuid NULL,
        "storage_key" character varying(512) NOT NULL,
        "file_name" character varying(255) NOT NULL,
        "content_type" character varying(128) NOT NULL,
        "byte_size" bigint NOT NULL,
        "caption" character varying(255) NULL,
        "created_by_user_id" uuid NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_vehicle_attachments" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_vehicle_attachments_owner" ON "billing_vehicle_attachments" ("owner_type", "owner_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_geocode_cache" (
        "cache_key" character varying(64) NOT NULL,
        "result" jsonb NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_geocode_cache" PRIMARY KEY ("cache_key")
      )
    `);

    await queryRunner.query(
      `ALTER TABLE "billing_projects" ADD COLUMN IF NOT EXISTS "travel_price_per_km_net" numeric(12,4) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_projects" ADD COLUMN IF NOT EXISTS "travel_price_per_hour_net" numeric(12,4) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_supplier_invoice_line_items" ADD COLUMN IF NOT EXISTS "vehicle_id" uuid NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_supplier_invoice_line_items" DROP COLUMN IF EXISTS "vehicle_id"`);
    await queryRunner.query(`ALTER TABLE "billing_projects" DROP COLUMN IF EXISTS "travel_price_per_hour_net"`);
    await queryRunner.query(`ALTER TABLE "billing_projects" DROP COLUMN IF EXISTS "travel_price_per_km_net"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_geocode_cache"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_attachments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_accidents"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_licence_checks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_maintenance_records"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_maintenance_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_fuel_entries"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_positions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_trip_revisions"`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS billing_vehicle_trip_revisions_immutable()`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicle_trips"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_vehicles"`);
  }
}
