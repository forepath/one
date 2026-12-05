import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decabill event types of `WEBHOOK_SENSITIVE_EVENT_TYPES` (snapshot of 2026-12-05, Decabill catalog only): GET
 * webhooks put the payload into the query string, so they must not deliver these events.
 * Not exported: TypeORM instantiates every export of a migration file as a migration.
 */
const SENSITIVE_EVENT_TYPES: readonly string[] = [
  'user.created',
  'user.updated',
  'user.deleted',
  'ticket.created',
  'ticket.updated',
  'ticket.deleted',
  'ticket.comment.created',
  'attachment.created',
  'attachment.deleted',
  'setting.updated',
  'setting.deleted',
  'payment.initiated',
  'payment.succeeded',
  'payment.failed',
  'invoice.created',
  'invoice.issued',
  'invoice.voided',
  'invoice.paid',
  'subscription.created',
  'subscription.updated',
  'subscription.canceled',
  'invoice.sent',
  'accounting.journal_entry.posted',
  'accounting.journal_entry.reversed',
  'accounting.bank_transaction.matched',
  'accounting.bank_transaction.unmatched',
  'customer_profile.created',
  'customer_profile.updated',
  'customer_profile.deleted',
  'customer_profile.custom_data_added',
  'customer_profile.custom_data_updated',
  'customer_profile.custom_data_deleted',
  'customer_trust.level_changed',
  'vat_id.validation_succeeded',
  'vat_id.validation_failed',
  'vat_id.validation_pending',
  'vat_id.validation_unavailable',
  'supplier_profile.created',
  'supplier_profile.updated',
  'supplier_profile.deleted',
  'supplier_profile.custom_data_added',
  'supplier_profile.custom_data_updated',
  'supplier_profile.custom_data_deleted',
  'supplier_invoice.created',
  'supplier_invoice.updated',
  'supplier_invoice.deleted',
  'supplier_invoice.issued',
  'supplier_invoice.voided',
  'supplier_invoice.marked_paid',
  'supplier_invoice.marked_unpaid',
  'supplier_invoice.document_uploaded',
  'invoice.updated',
  'invoice.deleted',
  'invoice.unpaid',
  'invoice.overdue',
  'invoice.credited',
  'invoice.written_off',
  'invoice.refunded',
  'invoice.settlement_recorded',
  'invoice.tax_mode_applied',
  'credit_note.created',
  'dunning_notice.issued',
  'dunning_notice.sent',
  'dunning_case.paused',
  'dunning_case.resumed',
  'dunning_case.charges_waived',
  'dunning_case.closed',
  'collection_case.created',
  'collection_case.submitted',
  'collection_case.failed',
  'collection_case.payout_recorded',
  'collection_case.closed',
  'payment.refunded',
  'payment.auto_initiated',
  'payment.auto_retry_scheduled',
  'payment.auto_exhausted',
  'payment_method.attached',
  'auto_billing.enabled',
  'auto_billing.disabled',
  'subscription.cancel_scheduled',
  'subscription.resumed',
  'subscription.period_charged',
  'subscription.price_changed',
  'promotion.redemption.created',
  'backorder.created',
  'backorder.fulfilled',
  'backorder.canceled',
  'offer.created',
  'offer.updated',
  'offer.archived',
  'offer.revoked',
  'offer.accepted',
  'offer.declined',
  'offer.expired',
  'offer.sent',
  'offer.deleted',
  'offer.line.fulfilled',
  'offer.line.fulfillment_failed',
  'project.created',
  'project.updated',
  'project.deleted',
  'milestone.created',
  'milestone.updated',
  'milestone.deleted',
  'time_entry.created',
  'time_entry.updated',
  'time_entry.deleted',
  'vehicle.trip.created',
  'vehicle.trip.updated',
  'vehicle.trip.voided',
  'vehicle.fuel_entry.created',
  'vehicle.fuel_entry.updated',
  'vehicle.fuel_entry.voided',
  'vehicle.accident.created',
  'vehicle.accident.updated',
  'vehicle.accident.deleted',
  'vehicle.licence_check.created',
  'vehicle.licence_check.due',
  'vehicle.licence_check.overdue',
  'vehicle.licence_check.deleted',
  'inventory_lending.created',
  'inventory_lending.returned',
  'inventory_movement.created',
  'withdrawal_request.created',
  'withdrawal_request.accepted',
  'withdrawal_request.rejected',
  'letter.submitted',
  'letter.sent',
  'letter.delivered',
  'letter.undeliverable',
  'letter.action_required',
  'letter.canceled',
  'spool_job.completed',
  'spool_job.failed',
  'spool_job.canceled',
  'accounting.posting_issue.created',
  'accounting.posting_issue.resolved',
  'accounting.bank_import.completed',
  'accounting.bank_import.failed',
  'accounting.bank_import.rolled_back',
  'accounting.bank_transaction.ignored',
  'accounting.financial_account.sync_failed',
  'accounting.period.locked',
  'accounting.fiscal_year.opened',
  'accounting.fiscal_year.closed',
  'accounting.vat_return.computed',
  'accounting.vat_return.submitted',
  'accounting.vat_return.paid',
  'accounting.account.created',
  'accounting.account.updated',
  'accounting.account.deleted',
  'accounting.chart.created',
  'accounting.chart.accounts_imported',
  'accounting.fixed_asset.created',
  'accounting.fixed_asset.disposed',
  'accounting.depreciation.booked',
];
const DISABLED_REASON =
  'Disabled by migration: GET webhooks cannot deliver sensitive event types; all subscribed events were removed. Switch to POST and choose the events again.';

/**
 * Removes the sensitive event types from the subscriptions of GET webhook endpoints (the endpoint policy rejects them
 * since the sensitive set was extended; left in place they would block every endpoint update).
 *
 * Subscriptions are matched by containment, so an empty list means "no events" (never "all events"). An endpoint
 * whose subscriptions were all sensitive is disabled with a `disabled_reason` instead of silently idling, so the admin
 * sees it in the console. Not reversible: the removed subscriptions are not restored by `down`.
 */
export class RemoveSensitiveEventsFromGetWebhooks1796240000000 implements MigrationInterface {
  name = 'RemoveSensitiveEventsFromGetWebhooks1796240000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('webhook_endpoints'))) {
      return;
    }

    await queryRunner.query(
      `
      UPDATE "webhook_endpoints" AS e
      SET "subscribed_events" = filtered.events,
          "enabled" = CASE WHEN jsonb_array_length(filtered.events) = 0 THEN false ELSE e."enabled" END,
          "disabled_reason" = CASE
            WHEN jsonb_array_length(filtered.events) = 0 THEN $2
            ELSE e."disabled_reason"
          END,
          "updated_at" = now()
      FROM (
        SELECT w."id",
               COALESCE(
                 (
                   SELECT jsonb_agg(value ORDER BY ordinality)
                   FROM jsonb_array_elements_text(w."subscribed_events") WITH ORDINALITY AS t(value, ordinality)
                   WHERE value <> ALL($1::text[])
                 ),
                 '[]'::jsonb
               ) AS events
        FROM "webhook_endpoints" w
        WHERE w."http_method"::text = 'GET' AND w."subscribed_events" ?| $1::text[]
      ) AS filtered
      WHERE e."id" = filtered."id"
      `,
      [[...SENSITIVE_EVENT_TYPES], DISABLED_REASON],
    );
  }

  public async down(): Promise<void> {
    // Irreversible: removed subscriptions of GET endpoints are not restored (they would violate the endpoint policy).
  }
}
