import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Employee profiles of admin and manager accounts (`EMP-{nnnnnn}`, own counter per number scope). A profile keeps its
 * own tenant so it outlives a demotion or the deletion of its account (shown as a former employee).
 */
export class AddEmployeeProfiles1798000000000 implements MigrationInterface {
  name = 'AddEmployeeProfiles1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_employee_number_sequences" (
        "scope_key" character varying(64) NOT NULL,
        "last_value" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_billing_employee_number_sequences" PRIMARY KEY ("scope_key")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_employee_profiles" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "employee_number" character varying(50) NOT NULL,
        "number_scope" character varying(64) NOT NULL DEFAULT '__shared__',
        "first_name" character varying(255) NULL,
        "last_name" character varying(255) NULL,
        "address_line_1" character varying(255) NULL,
        "address_line_2" character varying(255) NULL,
        "postal_code" character varying(30) NULL,
        "city" character varying(255) NULL,
        "state" character varying(255) NULL,
        "country" character varying(2) NULL,
        "email" character varying(255) NULL,
        "phone" character varying(50) NULL,
        "custom_data" text NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_employee_profiles" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_billing_employee_profiles_user_id" UNIQUE ("user_id"),
        CONSTRAINT "uq_billing_employee_profiles_number_scope_number" UNIQUE ("number_scope", "employee_number")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_employee_profiles_tenant"
      ON "billing_employee_profiles" ("tenant_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_employee_profiles_tenant"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_employee_profiles"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_employee_number_sequences"`);
  }
}
