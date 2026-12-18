import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Integrated (first-party) catalog add-ons: flag on billing_addons. The add-ons themselves are registered per tenant
 * on startup (IntegratedAddonCatalogService), which also adopts existing catalog add-ons of those modules.
 */
export class AddIntegratedAddons1799200000000 implements MigrationInterface {
  name = 'AddIntegratedAddons1799200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_addons"
      ADD COLUMN "is_integrated" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_addons" DROP COLUMN "is_integrated"`);
  }
}
