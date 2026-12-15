import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Holds on generated DNS subdomain labels: "Generate" reserves a free label for one service for a short time; the
 * subdomain is only created when the customer confirms ("Add subdomain").
 */
export class AddDnsLabelHolds1798600000000 implements MigrationInterface {
  name = 'AddDnsLabelHolds1798600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_dns_label_holds" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "zone_id" uuid NOT NULL,
        "label" character varying(63) NOT NULL,
        "subscription_id" uuid NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_dns_label_holds" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_dns_label_holds_zone" FOREIGN KEY ("zone_id")
          REFERENCES "billing_dns_zones"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_dns_label_holds_subscription" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_dns_label_holds_zone_label" ON "billing_dns_label_holds" ("zone_id", "label")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_dns_label_holds_subscription" ON "billing_dns_label_holds" ("subscription_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_dns_label_holds"`);
  }
}
