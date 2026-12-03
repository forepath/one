import {
  limitActionCenterSql,
  type ActionCenterSqlRunner,
  setupGroup,
  taskGroup,
  toCount,
  toDateString,
  toDecimalString,
  toIsoString,
  type ActionCenterCollectContext,
  type ActionCenterGroupDraft,
  type ActionCenterSource,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DECABILL_ACTION_TYPES as T } from './decabill-action-center.types';

/** Unassigned bookings older than this are history (rebuild a period instead). */
const UNASSIGNED_WINDOW_DAYS = 90;

/**
 * Cost accounting to-dos of the tenant: cost centers exist but none is the default (everything without a rule stays
 * unassigned), and recent documents whose bookings have no cost center (one item per document).
 */
@Injectable()
export class BillingCostCentersActionSource implements ActionCenterSource {
  readonly key = 'decabill.cost_centers';
  readonly types = [T.costCentersNoDefault, T.costCentersUnassigned];

  private readonly sql: ActionCenterSqlRunner;

  constructor(dataSource: DataSource) {
    this.sql = limitActionCenterSql(dataSource);
  }

  async collect(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const tenantId = context.scopeKey;
    const since = new Date(context.now.getTime() - UNASSIGNED_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
    const [centers, unassigned] = await Promise.all([
      this.sql.query(
        `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE is_default AND active) AS defaults
           FROM billing_cost_centers WHERE tenant_id = $1 AND active`,
        [tenantId],
      ) as Promise<Array<{ total: string; defaults: string }>>,
      this.sql.query(
        `SELECT b.source_type, b.source_id, MAX(b.document_number) AS document_number, MAX(b.booking_date)::text AS booking_date,
                SUM(ABS(b.amount)) AS amount, MAX(b.currency) AS currency, MAX(b.created_at) AS at,
                COUNT(*) OVER () AS total
           FROM billing_cost_center_bookings b
          WHERE b.tenant_id = $1 AND b.cost_center_id IS NULL AND b.booking_date >= $2::date
          GROUP BY b.source_type, b.source_id
         HAVING SUM(b.amount) <> 0
          ORDER BY MAX(b.booking_date) DESC
          LIMIT $3`,
        [tenantId, since, context.itemLimit],
      ) as Promise<
        Array<{
          source_type: string;
          source_id: string;
          document_number: string | null;
          booking_date: string;
          amount: string;
          currency: string;
          at: Date;
          total: string;
        }>
      >,
    ]);
    const centerCount = toCount(centers[0]?.total);
    // Without any cost center the feature is unused: no to-dos.
    const inUse = centerCount > 0;

    return [
      ...setupGroup(
        { type: T.costCentersNoDefault, category: 'accounting', severity: 'info' },
        inUse && toCount(centers[0]?.defaults) === 0,
      ),
      ...(inUse
        ? taskGroup(
            { type: T.costCentersUnassigned, category: 'accounting', severity: 'warning' },
            toCount(unassigned[0]?.total),
            unassigned.map((row) => ({
              id: `${row.source_type}:${row.source_id}`,
              occurredAt: toIsoString(row.at),
              params: {
                sourceType: row.source_type,
                documentNumber: row.document_number,
                bookingDate: toDateString(row.booking_date),
                amount: toDecimalString(row.amount),
                currency: row.currency,
              },
            })),
          )
        : []),
    ];
  }
}
