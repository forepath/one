import { MigrationInterface, QueryRunner } from 'typeorm';

/** Plan terms a subscription keeps when its plan is changed for new orders only. */
export class AddSubscriptionFrozenPricing1799902100000 implements MigrationInterface {
  name = 'AddSubscriptionFrozenPricing1799902100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_subscriptions" ADD COLUMN IF NOT EXISTS "frozen_pricing" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_subscriptions" DROP COLUMN IF EXISTS "frozen_pricing"`);
  }
}
