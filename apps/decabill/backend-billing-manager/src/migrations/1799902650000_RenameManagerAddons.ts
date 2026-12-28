import { MigrationInterface, QueryRunner } from 'typeorm';

/** Module key, former and current name of the built-in add-ons that were called "... Manager". */
const NAMES: ReadonlyArray<readonly [moduleKey: string, former: string, current: string]> = [
  ['dns-manager', 'DNS Manager', 'DNS'],
  ['container-manager', 'Container Manager', 'Containers'],
  ['update-manager', 'Update Manager', 'Updates'],
  ['network-manager', 'Network Manager', 'Network'],
];

/**
 * The catalog keeps a copy of the name of a built-in add-on from when it was registered. Only the untouched original
 * is replaced: a name an admin wrote stays. Keys, orders and issued documents do not change.
 */
export class RenameManagerAddons1799902650000 implements MigrationInterface {
  name = 'RenameManagerAddons1799902650000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [moduleKey, former, current] of NAMES) {
      await this.rename(queryRunner, moduleKey, former, current);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [moduleKey, former, current] of NAMES) {
      await this.rename(queryRunner, moduleKey, current, former);
    }
  }

  private async rename(queryRunner: QueryRunner, moduleKey: string, from: string, to: string): Promise<void> {
    await queryRunner.query(
      `UPDATE "billing_addons" SET "name" = $1 WHERE "module_key" = $2 AND "is_integrated" = true AND "name" = $3`,
      [to, moduleKey, from],
    );
  }
}
