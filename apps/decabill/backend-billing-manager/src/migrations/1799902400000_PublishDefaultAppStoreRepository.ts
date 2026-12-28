import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The official templates are public anyway: their apps are listed publicly unless an admin switches it off. A default
 * repository with another URL (setting) may be private and stays off.
 */
export class PublishDefaultAppStoreRepository1799902400000 implements MigrationInterface {
  name = 'PublishDefaultAppStoreRepository1799902400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "billing_app_store_repositories" SET "public_listing" = true WHERE "is_default" = true AND "url" = 'https://github.com/forepath/application-templates.git'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "billing_app_store_repositories" SET "public_listing" = false WHERE "is_default" = true AND "url" = 'https://github.com/forepath/application-templates.git'`,
    );
  }
}
