import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Interconnect peering hardening: prefix changes after acceptance are proposals the other side confirms
 * (`pending_prefixes_a` / `pending_prefixes_b`, null = no open proposal), and the networks of each host's primary
 * interface are cached (`primary_networks`) so peering prefixes overlapping a host's underlay are never imported there
 * and gateways cannot announce them; the warnings of the last desired host state (`host_warnings`, e.g. dropped peering
 * prefixes) are kept for the service overview.
 */
export class AddInterconnectPeeringPendingPrefixes1799901100000 implements MigrationInterface {
  name = 'AddInterconnectPeeringPendingPrefixes1799901100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_interconnect_peerings"
        ADD COLUMN IF NOT EXISTS "pending_prefixes_a" jsonb,
        ADD COLUMN IF NOT EXISTS "pending_prefixes_b" jsonb
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_interconnect_summaries"
        ADD COLUMN IF NOT EXISTS "primary_networks" jsonb NOT NULL DEFAULT '[]',
        ADD COLUMN IF NOT EXISTS "host_warnings" jsonb NOT NULL DEFAULT '[]'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_interconnect_summaries" DROP COLUMN IF EXISTS "host_warnings", DROP COLUMN IF EXISTS "primary_networks"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_interconnect_peerings"
        DROP COLUMN IF EXISTS "pending_prefixes_b",
        DROP COLUMN IF EXISTS "pending_prefixes_a"
    `);
  }
}
