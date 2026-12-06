import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `fulfilling`: a backorder retry atomically claims the backorder (pending / retrying → fulfilling) before it creates a
 * subscription or provisions a server, so a customer retry and the backorder retry job can never fulfil it twice.
 */
export class AddBackorderFulfillingStatus1797400000031 implements MigrationInterface {
  name = 'AddBackorderFulfillingStatus1797400000031';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE "backorder_status_enum" ADD VALUE IF NOT EXISTS 'fulfilling'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Enum values cannot be dropped in PostgreSQL; claimed backorders go back to `retrying` and the value stays defined.
    await queryRunner.query(`UPDATE "billing_backorders" SET "status" = 'retrying' WHERE "status" = 'fulfilling'`);
  }
}
