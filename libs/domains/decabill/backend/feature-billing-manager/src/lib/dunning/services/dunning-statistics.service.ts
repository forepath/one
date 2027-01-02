import {
  type FxUnconverted,
  fxConvertSql,
  mergeUnconverted,
  toUnconverted,
  type ExchangeRatesApi,
  EXCHANGE_RATES,
} from '@decabill/tax-currency-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, Inject } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { fillMeterHistoryPeriodSeries } from '../../utils/meter-history-date.util';
import { roundMoney } from '../../utils/settlement-state.util';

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
  /** ISO 4217 code of every amount (functional currency: flows at `occurred_at`, open balances at today's rate). */
  currency: string;
  /** Amounts left out (no exchange rate), per original currency. */
  unconverted: FxUnconverted[];
  from: string;
  to: string;
  groupBy: 'day' | 'month';
}

type SeriesKey = keyof Omit<DunningStatisticsSeriesPoint, 'period'>;

/** Signed contribution of a settlement row to the dunning figures (reversals count negative), in its own currency. */
const SETTLEMENT_SIGNED_AMOUNT = `CASE WHEN s.type IN ('interest_reversal', 'dunning_charge_reversal', 'write_off_reversal') THEN -s.amount ELSE s.amount END`;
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
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
  ) {}

  async getStatistics(params: {
    from: Date;
    to: Date;
    groupBy: 'day' | 'month';
    userId?: string;
  }): Promise<DunningStatisticsDto> {
    const tenantId = getRequiredTenantId();
    const currency = this.fx.functionalCurrency();
    const trunc = params.groupBy === 'month' ? 'month' : 'day';
    const seriesParams: unknown[] = [tenantId, params.from, params.to, currency];
    const seriesUser = params.userId ? `AND i.user_id = $${seriesParams.push(params.userId)}` : '';
    // Settlements carry the invoice currency; each converts at its own date (NULL without a rate: left out).
    const amount = fxConvertSql('s.amount', 'COALESCE(s.currency, i.currency)', 'CAST(s.occurred_at AS date)', '$4');
    const seriesFrom = `FROM billing_document_settlements s
           JOIN billing_invoices i ON i.id = s.document_id
           JOIN users u ON u.id = i.user_id
          WHERE s.document_type = 'invoice' AND u.tenant_id = $1
            AND s.occurred_at >= $2 AND s.occurred_at <= $3
            AND (s.type IN ('default_interest', 'interest_reversal', 'dunning_charge', 'dunning_charge_reversal')
                 OR (s.source = 'collection' AND s.type IN ('payment', 'write_off', 'write_off_reversal')))
            ${seriesUser}`;
    const rows: Array<{ period: Date; interest: string; charges: string; recovered: string; written_off: string }> =
      await this.dataSource.query(
        `SELECT DATE_TRUNC('${trunc}', s.occurred_at) AS period,
                COALESCE(SUM(CASE s.type WHEN 'default_interest' THEN ${amount} WHEN 'interest_reversal' THEN -${amount} ELSE 0 END), 0) AS interest,
                COALESCE(SUM(CASE s.type WHEN 'dunning_charge' THEN ${amount} WHEN 'dunning_charge_reversal' THEN -${amount} ELSE 0 END), 0) AS charges,
                COALESCE(SUM(CASE WHEN s.type = 'payment' AND s.source = 'collection' THEN ${amount} ELSE 0 END), 0) AS recovered,
                COALESCE(SUM(CASE WHEN s.source <> 'collection' THEN 0 WHEN s.type = 'write_off' THEN ${amount} WHEN s.type = 'write_off_reversal' THEN -${amount} ELSE 0 END), 0) AS written_off
           ${seriesFrom}
          GROUP BY 1
          ORDER BY 1`,
        seriesParams,
      );
    const seriesUnconverted: Array<{ currency: string; amount: string }> = await this.dataSource.query(
      `SELECT UPPER(COALESCE(s.currency, i.currency)) AS currency, SUM(${SETTLEMENT_SIGNED_AMOUNT}) AS amount
         ${seriesFrom}
          AND ${amount} IS NULL
        GROUP BY 1`,
      seriesParams,
    );
    const sparse: DunningStatisticsSeriesPoint[] = (rows ?? []).map((row) => ({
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
    const open = await this.openByLevel(tenantId, currency, params.userId);

    return {
      series,
      totals: {
        interestCollected: sum('interestCollected'),
        chargesCollected: sum('chargesCollected'),
        collectionRecovered: sum('collectionRecovered'),
        collectionWrittenOff: sum('collectionWrittenOff'),
      },
      byLevel: open.buckets,
      levelCount: (await this.levels.getLevels()).length,
      currency,
      // Collected amounts and open balances are different money: their left-out amounts add up.
      unconverted: mergeUnconverted(toUnconverted(seriesUnconverted), open.unconverted),
      from,
      to,
      groupBy: params.groupBy,
    };
  }

  /** Today's open balances by dunning state in `currency` (today's rate; balances without a rate are left out). */
  private async openByLevel(
    tenantId: string,
    currency: string,
    userId?: string,
  ): Promise<{ buckets: DunningStatisticsLevelBucket[]; unconverted: FxUnconverted[] }> {
    const params: unknown[] = [tenantId, currency];
    const userFilter = userId ? `AND i.user_id = $${params.push(userId)}` : '';
    const balance = fxConvertSql('i.balance_due', 'i.currency', 'CURRENT_DATE', '$2');
    const openFrom = `FROM billing_invoices i
           JOIN users u ON u.id = i.user_id
           LEFT JOIN billing_dunning_cases c ON c.invoice_id = i.id AND c.status <> 'closed'
          WHERE u.tenant_id = $1
            AND i.status IN ('issued', 'partially_paid', 'overdue') AND i.balance_due > 0
            AND (i.status = 'overdue' OR c.id IS NOT NULL)
            ${userFilter}`;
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
                COALESCE(SUM(${balance}), 0) AS amount
           ${openFrom}
          GROUP BY 1, 2
          ORDER BY 1, 2`,
        params,
      );
    const unconverted: Array<{ currency: string; amount: string }> = await this.dataSource.query(
      `SELECT UPPER(i.currency) AS currency, SUM(i.balance_due) AS amount
         ${openFrom}
          AND ${balance} IS NULL
        GROUP BY 1`,
      params,
    );
    const buckets = (rows ?? [])
      .map((row) => ({
        key: row.bucket as DunningStatisticsLevelBucket['key'],
        level: row.level === null ? null : Number(row.level),
        count: Number(row.count),
        amount: roundMoney(Number(row.amount)),
      }))
      .sort((a, b) => BUCKET_ORDER[a.key] - BUCKET_ORDER[b.key] || (a.level ?? 0) - (b.level ?? 0));

    return { buckets, unconverted: toUnconverted(unconverted) };
  }
}
