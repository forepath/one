import { MigrationInterface, QueryRunner } from 'typeorm';

/** Plan backorders keep the delivery address chosen at order time (plans that ship goods). */
export class AddBackorderDeliveryAddress1797500000002 implements MigrationInterface {
  name = 'AddBackorderDeliveryAddress1797500000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_backorders" ADD COLUMN IF NOT EXISTS "delivery_address" jsonb NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_backorders" DROP COLUMN IF EXISTS "delivery_address"`);
  }
}
