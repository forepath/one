import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Order confirmations and delayed invoicing of accepted offers.
 *
 * - `billing_offers.invoicing_mode` / `invoice_delay_days`: when the standard / article lines of an accepted offer
 *   are invoiced (`immediate`, `delayed`, `manual`). Null on drafts inherits the global default; frozen on archive.
 *   Offers archived before this migration were invoiced on acceptance, so they are backfilled with `immediate`.
 * - `billing_offers.accepted_by_admin`: the acceptance was recorded by an admin (given outside the customer account).
 * - `billing_offers.confirmation_*`: the order confirmation PDF (`{offerNumber}-OC`) generated on acceptance and its
 *   delivery state (like `sent_at` / `sent_via` of the offer itself).
 * - `billing_invoices.scheduled_issue_at`: release date of a draft invoice held for an accepted offer (`delayed`);
 *   null on held drafts waits for an admin (`manual`).
 * - `document_type` of letters and spool jobs grows to 32 characters (`order_confirmation`).
 */
export class AddOfferOrderConfirmationAndInvoicing1799400000000 implements MigrationInterface {
  name = 'AddOfferOrderConfirmationAndInvoicing1799400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_offers" ADD COLUMN IF NOT EXISTS "invoicing_mode" varchar(16) NULL`);
    await queryRunner.query(`ALTER TABLE "billing_offers" ADD COLUMN IF NOT EXISTS "invoice_delay_days" int NULL`);
    await queryRunner.query(
      `ALTER TABLE "billing_offers" ADD COLUMN IF NOT EXISTS "accepted_by_admin" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_offers" ADD COLUMN IF NOT EXISTS "confirmation_number" varchar(80) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_offers" ADD COLUMN IF NOT EXISTS "confirmation_pdf_storage_key" varchar(512) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_offers" ADD COLUMN IF NOT EXISTS "confirmation_sent_at" TIMESTAMP NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_offers" ADD COLUMN IF NOT EXISTS "confirmation_sent_via" varchar(16) NULL`,
    );
    await queryRunner.query(
      `UPDATE "billing_offers" SET "invoicing_mode" = 'immediate' WHERE "status" <> 'draft' AND "invoicing_mode" IS NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "billing_invoices" ADD COLUMN IF NOT EXISTS "scheduled_issue_at" TIMESTAMP NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_billing_invoices_offer_held_release"
       ON "billing_invoices" ("status", "scheduled_issue_at") WHERE "offer_id" IS NOT NULL`,
    );

    await queryRunner.query(`ALTER TABLE "billing_postal_letters" ALTER COLUMN "document_type" TYPE varchar(32)`);
    await queryRunner.query(`ALTER TABLE "billing_spool_jobs" ALTER COLUMN "document_type" TYPE varchar(32)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "billing_postal_letters" WHERE "document_type" = 'order_confirmation'`);
    await queryRunner.query(
      `UPDATE "billing_spool_jobs" SET "document_type" = NULL WHERE "document_type" = 'order_confirmation'`,
    );
    await queryRunner.query(`ALTER TABLE "billing_spool_jobs" ALTER COLUMN "document_type" TYPE varchar(16)`);
    await queryRunner.query(`ALTER TABLE "billing_postal_letters" ALTER COLUMN "document_type" TYPE varchar(16)`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_billing_invoices_offer_held_release"`);
    await queryRunner.query(`ALTER TABLE "billing_invoices" DROP COLUMN IF EXISTS "scheduled_issue_at"`);
    await queryRunner.query(`ALTER TABLE "billing_offers" DROP COLUMN IF EXISTS "confirmation_sent_via"`);
    await queryRunner.query(`ALTER TABLE "billing_offers" DROP COLUMN IF EXISTS "confirmation_sent_at"`);
    await queryRunner.query(`ALTER TABLE "billing_offers" DROP COLUMN IF EXISTS "confirmation_pdf_storage_key"`);
    await queryRunner.query(`ALTER TABLE "billing_offers" DROP COLUMN IF EXISTS "confirmation_number"`);
    await queryRunner.query(`ALTER TABLE "billing_offers" DROP COLUMN IF EXISTS "accepted_by_admin"`);
    await queryRunner.query(`ALTER TABLE "billing_offers" DROP COLUMN IF EXISTS "invoice_delay_days"`);
    await queryRunner.query(`ALTER TABLE "billing_offers" DROP COLUMN IF EXISTS "invoicing_mode"`);
  }
}
