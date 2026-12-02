import {
  limitActionCenterSql,
  type ActionCenterSqlRunner,
  taskGroup,
  toCount,
  toIsoString,
  type ActionCenterCollectContext,
  type ActionCenterGroupDraft,
  type ActionCenterSource,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DECABILL_ACTION_TYPES as T, PROFILE_DISPLAY_NAME_SQL } from './decabill-action-center.types';

function shortText(value: string | null): string | null {
  return value ? value.slice(0, 200) : null;
}

/**
 * Dunning and collection to-dos of the tenant: proposals waiting for release (proposal mode), invoices ready for the
 * collection handover, issued notices not sent yet, collection cases that could not be submitted or whose invoice was
 * settled directly, and suspended services. Scoped through the rows' `tenant_id` (services: the owner's tenant).
 */
@Injectable()
export class BillingDunningActionSource implements ActionCenterSource {
  readonly key = 'decabill.dunning';
  readonly types = [
    T.dunningDue,
    T.dunningReadyForCollection,
    T.dunningNoticesUnsent,
    T.collectionFailed,
    T.collectionSettled,
    T.servicesSuspended,
  ];

  private readonly sql: ActionCenterSqlRunner;

  constructor(dataSource: DataSource) {
    this.sql = limitActionCenterSql(dataSource);
  }

  async collect(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const groups = await Promise.all([
      this.dueCases(context, 'notice'),
      this.dueCases(context, 'handover'),
      this.unsentNotices(context),
      this.collectionCases(context),
      this.settledCollectionCases(context),
      this.suspendedServices(context),
    ]);

    return groups.flat();
  }

  /**
   * Active cases whose next step is due. Whether the step is a notice or the handover depends on the tenant's level
   * count (own levels, else the three built-in defaults).
   */
  private async dueCases(
    context: ActionCenterCollectContext,
    step: 'notice' | 'handover',
  ): Promise<ActionCenterGroupDraft[]> {
    const rows: Array<{
      id: string;
      invoice_id: string;
      number: string | null;
      customer: string | null;
      level: number;
      next_action_on: string;
      balance_due: string;
      currency: string;
      total: string;
    }> = await this.sql.query(
      `WITH level_count AS (
         SELECT COALESCE(NULLIF((SELECT COUNT(*) FROM billing_dunning_levels l WHERE l.tenant_id = $1), 0), 3) AS n
       )
       SELECT c.id, c.invoice_id, i.invoice_number AS number, ${PROFILE_DISPLAY_NAME_SQL('cp')} AS customer, c.level,
              c.next_action_on, i.balance_due, i.currency, COUNT(*) OVER () AS total
         FROM billing_dunning_cases c
         JOIN billing_invoices i ON i.id = c.invoice_id
         LEFT JOIN billing_customer_profiles cp ON cp.user_id = c.user_id
        WHERE c.tenant_id = $1 AND c.status = 'active' AND c.next_action_on IS NOT NULL AND c.next_action_on <= $3::date
          AND COALESCE(cp.dunning_blocked, false) = false
          AND c.level ${step === 'notice' ? '<' : '>='} (SELECT n FROM level_count)
        ORDER BY c.next_action_on ASC
        LIMIT $2`,
      [context.scopeKey, context.itemLimit, context.now.toISOString().slice(0, 10)],
    );

    return taskGroup(
      step === 'notice'
        ? { type: T.dunningDue, category: 'receivables', severity: 'warning' }
        : { type: T.dunningReadyForCollection, category: 'receivables', severity: 'danger' },
      toCount(rows[0]?.total),
      rows.map((row) => ({
        id: row.invoice_id,
        occurredAt: toIsoString(row.next_action_on),
        params: {
          invoiceId: row.invoice_id,
          number: row.number,
          customer: row.customer,
          level: Number(row.level),
          balanceDue: Number(row.balance_due),
          currency: row.currency,
        },
      })),
    );
  }

  private async unsentNotices(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const rows: Array<{
      id: string;
      invoice_id: string;
      number: string;
      level_name: string;
      invoice_number: string | null;
      created_at: Date;
      total: string;
    }> = await this.sql.query(
      `SELECT n.id, n.invoice_id, n.number, n.level_name, i.invoice_number, n.created_at, COUNT(*) OVER () AS total
         FROM billing_dunning_notices n
         JOIN billing_dunning_cases c ON c.id = n.case_id
         JOIN billing_invoices i ON i.id = n.invoice_id
        WHERE n.tenant_id = $1 AND n.sent_at IS NULL AND c.status IN ('active', 'paused')
          AND i.status IN ('issued', 'partially_paid', 'overdue')
        ORDER BY n.created_at DESC
        LIMIT $2`,
      [context.scopeKey, context.itemLimit],
    );

    return taskGroup(
      { type: T.dunningNoticesUnsent, category: 'receivables', severity: 'warning' },
      toCount(rows[0]?.total),
      rows.map((row) => ({
        id: row.id,
        occurredAt: toIsoString(row.created_at),
        params: {
          noticeId: row.id,
          invoiceId: row.invoice_id,
          number: row.number,
          levelName: row.level_name,
          invoiceNumber: row.invoice_number,
        },
      })),
    );
  }

  private async collectionCases(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const rows: Array<{ id: string; number: string; reason: string | null; updated_at: Date; total: string }> =
      await this.sql.query(
        `SELECT c.id, c.number, c.status_reason AS reason, c.updated_at, COUNT(*) OVER () AS total
           FROM billing_collection_cases c
          WHERE c.tenant_id = $1 AND c.status = 'failed'
          ORDER BY c.updated_at DESC
          LIMIT $2`,
        [context.scopeKey, context.itemLimit],
      );

    return taskGroup(
      { type: T.collectionFailed, category: 'receivables', severity: 'danger' },
      toCount(rows[0]?.total),
      rows.map((row) => ({
        id: row.id,
        occurredAt: toIsoString(row.updated_at),
        params: { caseId: row.id, number: row.number, reason: shortText(row.reason) },
      })),
    );
  }

  /** Open collection cases whose invoice was settled outside the agency (direct payment): close them. */
  private async settledCollectionCases(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const rows: Array<{
      id: string;
      number: string;
      invoice_number: string | null;
      paid_at: Date | null;
      total: string;
    }> = await this.sql.query(
      `SELECT c.id, c.number, i.invoice_number, COALESCE(i.paid_at, i.voided_at, c.updated_at) AS paid_at, COUNT(*) OVER () AS total
           FROM billing_collection_cases c
           JOIN billing_invoices i ON i.id = c.invoice_id
          WHERE c.tenant_id = $1 AND c.status <> 'closed' AND i.status IN ('paid', 'credited', 'written_off', 'void')
          ORDER BY paid_at DESC NULLS LAST
          LIMIT $2`,
      [context.scopeKey, context.itemLimit],
    );

    return taskGroup(
      { type: T.collectionSettled, category: 'receivables', severity: 'warning' },
      toCount(rows[0]?.total),
      rows.map((row) => ({
        id: row.id,
        occurredAt: toIsoString(row.paid_at),
        params: { caseId: row.id, number: row.number, invoiceNumber: row.invoice_number },
      })),
    );
  }

  private async suspendedServices(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const rows: Array<{
      id: string;
      subscription_id: string;
      label: string | null;
      source: string | null;
      reason: string | null;
      suspended_at: Date;
      customer: string | null;
      total: string;
    }> = await this.sql.query(
      `SELECT it.id, it.subscription_id, COALESCE(NULLIF(it.display_name, ''), it.hostname) AS label,
              it.suspension_source AS source, it.suspension_reason AS reason, it.suspended_at,
              ${PROFILE_DISPLAY_NAME_SQL('cp')} AS customer, COUNT(*) OVER () AS total
         FROM billing_subscription_items it
         JOIN billing_subscriptions s ON s.id = it.subscription_id
         JOIN users u ON u.id = s.user_id
         LEFT JOIN billing_customer_profiles cp ON cp.user_id = s.user_id
        WHERE u.tenant_id = $1 AND it.suspended_at IS NOT NULL AND s.status <> 'canceled'
        ORDER BY it.suspended_at DESC
        LIMIT $2`,
      [context.scopeKey, context.itemLimit],
    );

    return taskGroup(
      { type: T.servicesSuspended, category: 'subscriptions', severity: 'info' },
      toCount(rows[0]?.total),
      rows.map((row) => ({
        id: row.id,
        occurredAt: toIsoString(row.suspended_at),
        params: {
          subscriptionId: row.subscription_id,
          itemId: row.id,
          label: row.label,
          customer: row.customer,
          source: row.source,
          reason: shortText(row.reason),
        },
      })),
    );
  }
}
