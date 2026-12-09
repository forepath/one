import { MigrationInterface, QueryRunner } from 'typeorm';

/** Catalog pictures of service plans (cards of the plan order catalog; same storage as the shop article pictures). */
export class AddServicePlanImages1797800000000 implements MigrationInterface {
  name = 'AddServicePlanImages1797800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_service_plan_images" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "plan_id" uuid NOT NULL,
        "stored_file_id" uuid NULL,
        "storage_key" varchar(512) NOT NULL,
        "file_name" varchar(255) NOT NULL,
        "content_type" varchar(128) NOT NULL,
        "byte_size" bigint NOT NULL,
        "alt_text" varchar(255) NULL,
        "position" int NOT NULL DEFAULT 0,
        "created_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_billing_service_plan_images" PRIMARY KEY ("id"),
        CONSTRAINT "fk_billing_service_plan_images_plan" FOREIGN KEY ("plan_id")
          REFERENCES "billing_service_plans" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_billing_service_plan_images_plan"
        ON "billing_service_plan_images" ("tenant_id", "plan_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_service_plan_images_plan"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_service_plan_images"`);
  }
}
