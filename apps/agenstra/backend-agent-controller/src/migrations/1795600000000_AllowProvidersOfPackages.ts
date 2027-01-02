import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Packages can add pipelines and imports, so the tables no longer name the allowed ones. The application refuses
 * providers that are not installed. Going back keeps rows of other providers and only checks new ones.
 */
export class AllowProvidersOfPackages1795600000000 implements MigrationInterface {
  name = 'AllowProvidersOfPackages1795600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "deployment_connections" DROP CONSTRAINT IF EXISTS "CHK_deployment_connections_provider"`,
    );
    await queryRunner.query(
      `ALTER TABLE "external_import_configs" DROP CONSTRAINT IF EXISTS "chk_external_import_provider"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "external_import_configs"
      ADD CONSTRAINT "chk_external_import_provider" CHECK ("provider" = 'atlassian') NOT VALID
    `);
    await queryRunner.query(`
      ALTER TABLE "deployment_connections"
      ADD CONSTRAINT "CHK_deployment_connections_provider"
      CHECK ("provider" IN ('github', 'gitlab', 'jenkins')) NOT VALID
    `);
  }
}
