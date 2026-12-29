import { MigrationInterface, QueryRunner } from 'typeorm';

/** Last comparison of a DNS zone with its provider, failed ones included (the background check works in this order). */
export class AddDnsZoneLastCheckedAt1799903000000 implements MigrationInterface {
  name = 'AddDnsZoneLastCheckedAt1799903000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_dns_zones" ADD COLUMN IF NOT EXISTS "last_checked_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(`
      UPDATE "billing_dns_zones" SET "last_checked_at" = "last_verified_at" WHERE "last_checked_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_dns_zones" DROP COLUMN IF EXISTS "last_checked_at"`);
  }
}
