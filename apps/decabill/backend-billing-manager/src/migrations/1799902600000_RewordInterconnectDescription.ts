import { MigrationInterface, QueryRunner } from 'typeorm';

const FORMER = 'Private networks between your servers and devices (WireGuard mesh, hub and spoke, peering).';
const CURRENT =
  'Private networks between your servers and devices (mesh, hub and spoke, peering), encrypted by default.';

/**
 * The catalog keeps a copy of the description of a built-in add-on from when it was registered. Only the untouched
 * original is replaced: a description an admin wrote stays.
 */
export class RewordInterconnectDescription1799902600000 implements MigrationInterface {
  name = 'RewordInterconnectDescription1799902600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.replaceDescription(queryRunner, FORMER, CURRENT);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.replaceDescription(queryRunner, CURRENT, FORMER);
  }

  private async replaceDescription(queryRunner: QueryRunner, from: string, to: string): Promise<void> {
    await queryRunner.query(
      `UPDATE "billing_addons" SET "description" = $1 WHERE "module_key" = 'interconnect' AND "is_integrated" = true AND "description" = $2`,
      [to, from],
    );
  }
}
