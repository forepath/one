import { MigrationInterface, QueryRunner } from 'typeorm';

const HOUR_MS = 60 * 60 * 1000;
/** Corrections that charged the used part of a period themselves (written before this migration). */
const ARREAR_KINDS = `'config_change_arrear', 'price_recalc_arrear', 'plan_price_migrate_arrear'`;

interface SubscriptionRow {
  id: string;
  user_id: string;
  currency: string | null;
  type: string;
  value: number;
  day: number | null;
  current_period_end: Date | null;
  next_billing_at: Date;
}

/**
 * Period charges store the time they cover (`bill_from` to `bill_until`) instead of deriving its start from the last
 * invoice.
 *
 * Existing data:
 * - waiting charges start where the previous charge of their subscription ended;
 * - manual invoices of the running period count as charges, so their time is not charged again;
 * - monthly plans with an interval of several months were renewed every month: their running period now lasts the whole
 *   interval;
 * - hourly and daily plans were billed once per invoice only: they continue from now on, missed periods stay free.
 */
export class AddBillingPeriodsToCharges1799902000000 implements MigrationInterface {
  name = 'AddBillingPeriodsToCharges1799902000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_open_positions" ADD COLUMN IF NOT EXISTS "bill_from" TIMESTAMP`);
    await queryRunner.query(`
      ALTER TABLE "billing_invoices"
        ADD COLUMN IF NOT EXISTS "service_period_start" TIMESTAMP,
        ADD COLUMN IF NOT EXISTS "service_period_end" TIMESTAMP
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_addons" ADD COLUMN IF NOT EXISTS "ended_with_subscription" boolean NOT NULL DEFAULT false`,
    );

    await this.addManualInvoices(queryRunner);
    await this.setStartOfWaitingCharges(queryRunner);
    await this.extendMultiMonthPeriods(queryRunner);
    await this.restartShortIntervals(queryRunner, new Date());
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "billing_subscription_addons" DROP COLUMN IF EXISTS "ended_with_subscription"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_invoices"
        DROP COLUMN IF EXISTS "service_period_end",
        DROP COLUMN IF EXISTS "service_period_start"
    `);
    await queryRunner.query(`ALTER TABLE "billing_open_positions" DROP COLUMN IF EXISTS "bill_from"`);
  }

  private async addManualInvoices(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "billing_open_positions"
        ("subscription_id", "user_id", "bill_until", "currency", "invoice_ref_id", "created_at")
      SELECT s."id", s."user_id", i."created_at", i."currency", i."id", i."created_at"
      FROM "billing_invoices" i
      JOIN "billing_subscriptions" s ON s."id" = i."subscription_id"
      JOIN "billing_service_plans" p ON p."id" = s."plan_id"
      WHERE s."status" <> 'canceled'
        AND p."bill_in_advance" = false
        AND p."billing_interval_type"::text <> 'once'
        AND i."status" <> 'draft'
        AND NOT EXISTS (SELECT 1 FROM "billing_open_positions" o WHERE o."invoice_ref_id" = i."id")
        AND EXISTS (
          SELECT 1 FROM "billing_invoice_line_items" l
          WHERE l."invoice_id" = i."id" AND l."service_plan_id" = s."plan_id"
        )
    `);
  }

  private async setStartOfWaitingCharges(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "billing_open_positions" pos
      SET "bill_from" = LEAST(pos."bill_until", COALESCE(
        (
          SELECT MAX(previous."bill_until")
          FROM "billing_open_positions" previous
          WHERE previous."subscription_id" = pos."subscription_id"
            AND previous."id" <> pos."id"
            AND previous."bill_until" < pos."bill_until"
            AND (previous."adjustment_net" IS NULL OR previous."adjustment_kind" IN (${ARREAR_KINDS}))
        ),
        GREATEST(s."created_at", s."confirmation_decided_at")
      ))
      FROM "billing_subscriptions" s
      WHERE s."id" = pos."subscription_id" AND pos."invoice_ref_id" IS NULL AND pos."adjustment_net" IS NULL
    `);
  }

  private async extendMultiMonthPeriods(queryRunner: QueryRunner): Promise<void> {
    const rows = await this.subscriptions(
      queryRunner,
      `p."billing_interval_type" = 'month' AND p."billing_interval_value" > 1 AND s."status" <> 'pending_cancel'`,
    );

    for (const row of rows) {
      const end = addMonths(row.next_billing_at, Number(row.value) - 1, row.day ?? 1);

      // Advance: the waiting or invoiced charge of the running period covers the longer period.
      await queryRunner.query(
        `UPDATE "billing_open_positions" SET "bill_until" = $1
         WHERE "subscription_id" = $2 AND "bill_until" = $3 AND "adjustment_net" IS NULL`,
        [end, row.id, row.next_billing_at],
      );
      await queryRunner.query(
        `UPDATE "billing_subscriptions" SET "current_period_end" = $1, "next_billing_at" = $1 WHERE "id" = $2`,
        [end, row.id],
      );
    }
  }

  private async restartShortIntervals(queryRunner: QueryRunner, now: Date): Promise<void> {
    const rows = await this.subscriptions(queryRunner, `p."billing_interval_type" IN ('hour', 'day')`);

    for (const row of rows) {
      const interval = Math.max(1, Number(row.value)) * (row.type === 'day' ? 24 : 1) * HOUR_MS;
      const missed = Math.floor((now.getTime() - row.next_billing_at.getTime()) / interval);

      if (missed < 1) {
        continue;
      }

      const restart = new Date(row.next_billing_at.getTime() + missed * interval);
      const waiting: Array<{ id: string }> = await queryRunner.query(
        `SELECT "id" FROM "billing_open_positions"
         WHERE "subscription_id" = $1 AND "invoice_ref_id" IS NULL AND "adjustment_net" IS NULL
         ORDER BY "bill_until" DESC`,
        [row.id],
      );

      if (waiting.length > 0) {
        // The recorded interval stays due; further ones are added to it from the restart on.
        await queryRunner.query(
          `UPDATE "billing_open_positions" SET "bill_from" = $1, "bill_until" = $2 WHERE "id" = $3`,
          [new Date(restart.getTime() - interval), restart, waiting[0].id],
        );
      } else {
        await queryRunner.query(
          `INSERT INTO "billing_open_positions"
             ("subscription_id", "user_id", "description", "bill_from", "bill_until", "currency")
           SELECT $1, $2, (
             SELECT "description" FROM "billing_open_positions"
             WHERE "subscription_id" = $1 AND "adjustment_net" IS NULL AND "description" IS NOT NULL
             ORDER BY "bill_until" DESC LIMIT 1
           ), $3, $3, $4`,
          [row.id, row.user_id, restart, row.currency ?? 'EUR'],
        );
      }

      await queryRunner.query(
        `UPDATE "billing_subscriptions"
         SET "current_period_start" = $1, "current_period_end" = $2, "next_billing_at" = $2 WHERE "id" = $3`,
        [new Date(restart.getTime() - interval), restart, row.id],
      );
    }
  }

  private async subscriptions(queryRunner: QueryRunner, condition: string): Promise<SubscriptionRow[]> {
    return await queryRunner.query(`
      SELECT s."id", s."user_id", s."currency", s."current_period_end", s."next_billing_at",
             p."billing_interval_type" AS "type", p."billing_interval_value" AS "value", p."billing_day_of_month" AS "day"
      FROM "billing_subscriptions" s
      JOIN "billing_service_plans" p ON p."id" = s."plan_id"
      WHERE s."status"::text NOT IN ('canceled', 'pending_confirmation') AND s."next_billing_at" IS NOT NULL AND ${condition}
    `);
  }
}

/** `date` plus `months`, on the billing day (or the last day of a shorter month). */
function addMonths(date: Date, months: number, day: number): Date {
  const result = new Date(date);

  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  result.setDate(Math.min(Math.max(day, 1), new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()));

  return result;
}
