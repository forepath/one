import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Interconnect per-link underlay endpoint selection: the customer can pin the underlay address of each server end of a
 * link (`endpoint_pin_a` / `endpoint_pin_b`, an address of that server, null = chosen automatically).
 */
export class AddInterconnectLinkEndpointPins1799901200000 implements MigrationInterface {
  name = 'AddInterconnectLinkEndpointPins1799901200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_interconnect_links"
        ADD COLUMN IF NOT EXISTS "endpoint_pin_a" varchar(64),
        ADD COLUMN IF NOT EXISTS "endpoint_pin_b" varchar(64)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_interconnect_links"
        DROP COLUMN IF EXISTS "endpoint_pin_b",
        DROP COLUMN IF EXISTS "endpoint_pin_a"
    `);
  }
}
