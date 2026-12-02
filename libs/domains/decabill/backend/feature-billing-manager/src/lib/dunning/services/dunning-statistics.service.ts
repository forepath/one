import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { fillMeterHistoryPeriodSeries } from '../../utils/meter-history-date.util';
import { roundMoney } from '../../utils/settlement-state.util';
import { getRequiredTenantId } from '../../utils/tenant-query.utils';

import { DunningLevelsService } from './dunning-levels.service';

export interface DunningStatisticsSeriesPoint {
  period: string;
  /** Default interest collected (net of interest taken back). */
  interestCollected: number;
  /** Flat fee and documented dunning costs collected (net of charges taken back). */
  chargesCollected: number;
  /** Collected by collection agencies (payouts applied to invoices). */
  collectionRecovered: number;
  /** Written off when collection cases were closed as uncollectible. */
  collectionWrittenOff: number;
}

/** Open receivables bucket: overdue without notice, a level, paused or in collection. */
export interface DunningStatisticsLevelBucket {
  key: 'overdue' | 'level' | 'paused' | 'in_collection';
  level: number | null;
  count: number;
  amount: number;
}

export interface DunningStatisticsDto {
  series: DunningStatisticsSeriesPoint[];
  totals: Omit<DunningStatisticsSeriesPoint, 'period'>;
  /** Snapshot of today's open receivables by dunning state (independent of the period). */
  byLevel: DunningStatisticsLevelBucket[];
  levelCount: number;
  from: string;
  to: string;
  groupBy: 'day' | 'month';
}

type SeriesKey = keyof Omit<DunningStatisticsSeriesPoint, 'period'>;

const BUCKET_ORDER: Record<DunningStatisticsLevelBucket['key'], number> = {
  overdue: 0,
  level: 1,
  paused: 2,
  in_collection: 3,
};

/**
 * Dunning figures for the billing statistics column (tenant-scoped, optional customer filter): collected charges and
 * collection outcomes over the period, plus today's open receivables by dunning level.
 */
@Injectable()
export class DunningStatisticsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly levels: DunningLevelsService,
  ) {}

  async getStatistics(params: {
    from: Date;
    to: Date;
    groupBy: 'day' | 'month';
    userId?: string;
  }): Promise<DunningStatisticsDto> {
    const tenantId = getRequiredTenantId();
    const trunc = params.groupBy === 'month' ? 'month' : 'day';
    const seriesParams: unknown[] = [tenantId, params.from, params.to];
    const seriesUser = params.userId ? `AND i.user_id = $${seriesParams.push(params.userId)}` : '';
    const rows: Array<{ period: Date; interest: string; charges: string; recovered: string; written_off: string }> =
      await this.dataSource.query(
        `SELECT DATE_TRUNC('${trunc}', s.occurred_at) AS period,
                SUM(CASE s.type WHEN 'default_interest' THEN s.amount WHEN 'interest_reversal' THEN -s.amount ELSE 0 END) AS interest,
                SUM(CASE s.type WHEN 'dunning_charge' THEN s.amount WHEN 'dunning_charge_reversal' THEN -s.amount ELSE 0 END) AS charges,
                SUM(CASE WHEN s.type = 'payment' AND s.source = 'collection' THEN s.amount ELSE 0 END) AS recovered,
                SUM(CASE WHEN s.type = 'write_off' AND s.source = 'collection' THEN s.amount ELSE 0 END) AS written_off
           FROM billing_document_settlements s
           JOIN billing_invoices i ON i.id = s.document_id
           JOIN users u ON u.id = i.user_id
          WHERE s.document_type = 'invoice' AND u.tenant_id = $1
            AND s.occurred_at >= $2 AND s.occurred_at <= $3
            AND (s.type IN ('default_interest', 'interest_reversal', 'dunning_charge', 'dunning_charge_reversal')
                 OR (s.source = 'collection' AND s.type IN ('payment', 'write_off')))
            ${seriesUser}
          GROUP BY 1
          ORDER BY 1`,
        seriesParams,
      );
    const sparse: DunningStatisticsSeriesPoint[] = rows.map((row) => ({
      period: row.period instanceof Date ? row.period.toISOString().slice(0, 10) : String(row.period).slice(0, 10),
      interestCollected: roundMoney(Number(row.interest)),
      chargesCollected: roundMoney(Number(row.charges)),
      collectionRecovered: roundMoney(Number(row.recovered)),
      collectionWrittenOff: roundMoney(Number(row.written_off)),
    }));
    const from = params.from.toISOString().slice(0, 10);
    const to = params.to.toISOString().slice(0, 10);
    const series = fillMeterHistoryPeriodSeries(sparse, from, to, params.groupBy, (period) => ({
      period,
      interestCollected: 0,
      chargesCollected: 0,
      collectionRecovered: 0,
      collectionWrittenOff: 0,
    }));
    const sum = (key: SeriesKey) => roundMoney(sparse.reduce((total, point) => total + point[key], 0));

    return {
      series,
      totals: {
        interestCollected: sum('interestCollected'),
        chargesCollected: sum('chargesCollected'),
        collectionRecovered: sum('collectionRecovered'),
        collectionWrittenOff: sum('collectionWrittenOff'),
      },
      byLevel: await this.openByLevel(tenantId, params.userId),
      levelCount: (await this.levels.getLevels()).length,
      from,
      to,
      groupBy: params.groupBy,
    };
  }

  private async openByLevel(tenantId: string, userId?: string): Promise<DunningStatisticsLevelBucket[]> {
    const params: unknown[] = [tenantId];
    const userFilter = userId ? `AND i.user_id = $${params.push(userId)}` : '';
    const rows: Array<{ bucket: string; level: number | null; count: string; amount: string }> =
      await this.dataSource.query(
        `SELECT CASE
                  WHEN c.status = 'in_collection' THEN 'in_collection'
                  WHEN c.status = 'paused' THEN 'paused'
                  WHEN c.id IS NULL OR c.level = 0 THEN 'overdue'
                  ELSE 'level'
                END AS bucket,
                CASE WHEN c.status = 'active' AND c.level > 0 THEN c.level ELSE NULL END AS level,
                COUNT(*) AS count,
                COALESCE(SUM(i.balance_due), 0) AS amount
           FROM billing_invoices i
           JOIN users u ON u.id = i.user_id
           LEFT JOIN billing_dunning_cases c ON c.invoice_id = i.id AND c.status <> 'closed'
          WHERE u.tenant_id = $1
            AND i.status IN ('issued', 'partially_paid', 'overdue') AND i.balance_due > 0
            AND (i.status = 'overdue' OR c.id IS NOT NULL)
            ${userFilter}
          GROUP BY 1, 2
          ORDER BY 1, 2`,
        params,
      );

    return rows
      .map((row) => ({
        key: row.bucket as DunningStatisticsLevelBucket['key'],
        level: row.level === null ? null : Number(row.level),
        count: Number(row.count),
        amount: roundMoney(Number(row.amount)),
      }))
      .sort((a, b) => BUCKET_ORDER[a.key] - BUCKET_ORDER[b.key] || (a.level ?? 0) - (b.level ?? 0));
  }
}
