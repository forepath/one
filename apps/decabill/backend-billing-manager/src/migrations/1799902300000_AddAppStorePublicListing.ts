import { MigrationInterface, QueryRunner } from 'typeorm';

/** Public app list of template repositories (`GET /contributor/addon/application-store/public-apps`): off for every existing repository. */
export class AddAppStorePublicListing1799902300000 implements MigrationInterface {
  name = 'AddAppStorePublicListing1799902300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_app_store_repositories"
        ADD COLUMN IF NOT EXISTS "public_listing" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "public_apps" jsonb
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_app_store_repositories"
        DROP COLUMN IF EXISTS "public_apps",
        DROP COLUMN IF EXISTS "public_listing"
    `);
  }
}
