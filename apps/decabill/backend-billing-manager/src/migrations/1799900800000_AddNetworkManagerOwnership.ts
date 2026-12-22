import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Network Manager owned rows: firewall rules and network entries created by another add-on module (e.g. Interconnect)
 * through the internal module API carry the owning module key and a module reference. Customers and admins cannot
 * remove them; the owner removes them through the same commit-confirm pipeline.
 */
export class AddNetworkManagerOwnership1799900800000 implements MigrationInterface {
  name = 'AddNetworkManagerOwnership1799900800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['billing_network_manager_rules', 'billing_network_manager_entries']) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "owner_module" character varying(64)`);
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "owner_ref" character varying(128)`);
    }

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_network_manager_rules_owner" ON "billing_network_manager_rules" ("item_id", "owner_module")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_network_manager_entries_owner" ON "billing_network_manager_entries" ("item_id", "owner_module")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_network_manager_entries_owner"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_billing_network_manager_rules_owner"`);

    for (const table of ['billing_network_manager_entries', 'billing_network_manager_rules']) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "owner_ref"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "owner_module"`);
    }
  }
}
