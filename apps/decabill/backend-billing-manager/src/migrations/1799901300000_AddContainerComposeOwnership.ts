import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Container Manager owned compose projects: projects deployed by another add-on (e.g. the Application Store) through
 * the internal module API carry the owning module key and a module reference; the Container Manager lists them
 * read-only and refuses changes. `origin` records (informational only) the template a detached project was prefilled
 * from.
 */
export class AddContainerComposeOwnership1799901300000 implements MigrationInterface {
  name = 'AddContainerComposeOwnership1799901300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_container_compose_projects" ADD COLUMN IF NOT EXISTS "owner_module" character varying(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_container_compose_projects" ADD COLUMN IF NOT EXISTS "owner_ref" character varying(128)`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_container_compose_projects" ADD COLUMN IF NOT EXISTS "origin" character varying(192)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_container_compose_projects_owner" ON "billing_container_compose_projects" ("subscription_item_id", "owner_module")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_container_compose_projects_owner"`);

    for (const column of ['origin', 'owner_ref', 'owner_module']) {
      await queryRunner.query(`ALTER TABLE "billing_container_compose_projects" DROP COLUMN IF EXISTS "${column}"`);
    }
  }
}
