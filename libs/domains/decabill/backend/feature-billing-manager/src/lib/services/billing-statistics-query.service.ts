import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { resolveCountryDisplayName } from '@forepath/shared/backend/util-i18n';
import { Injectable, Inject } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import type {
  BillingStatisticsByCountryDto,
  BillingStatisticsByProductDto,
  BillingStatisticsSummaryDto,
} from '../dto/admin-billing.dto';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { fillMeterHistoryPeriodSeries } from '../utils/meter-history-date.util';

/**
 * Turnover statistics of billed invoices. Every amount is in the tenant's functional currency, converted at each
 * invoice's issue date; invoices without a rate are left out and listed in `unconverted`.
 */
@Injectable()
export class BillingStatisticsQueryService {
  constructor(
    private readonly invoicesRepository: InvoicesRepository,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
  ) {}

  async getSummary(params: {
    from: Date;
    to: Date;
    groupBy: 'day' | 'month';
    userId?: string;
  }): Promise<BillingStatisticsSummaryDto> {
    const currency = this.fx.functionalCurrency();
    const [sparseSeries, paidCount, unconverted] = await Promise.all([
      this.invoicesRepository.sumPaidGrossByPeriod(params.from, params.to, params.groupBy, currency, params.userId),
      this.invoicesRepository.countPaidInPeriod(params.from, params.to, params.userId),
      this.invoicesRepository.findUnconvertedBilledInPeriod(params.from, params.to, currency, params.userId),
    ]);
    const from = params.from.toISOString().slice(0, 10);
    const to = params.to.toISOString().slice(0, 10);
    const series = fillMeterHistoryPeriodSeries(sparseSeries, from, to, params.groupBy, (period) => ({
      period,
      totalGross: 0,
    }));
    const totalGross = sparseSeries.reduce((sum, point) => sum + point.totalGross, 0);

    return {
      series,
      totalGross: Math.round(totalGross * 100) / 100,
      paidCount,
      currency,
      unconverted,
      from,
      to,
      groupBy: params.groupBy,
    };
  }

  async getByProduct(params: { from: Date; to: Date; userId?: string }): Promise<BillingStatisticsByProductDto> {
    const currency = this.fx.functionalCurrency();
    const [items, unconverted] = await Promise.all([
      this.invoicesRepository.sumByPlanInPeriod(params.from, params.to, currency, params.userId),
      this.invoicesRepository.findUnconvertedBilledInPeriod(params.from, params.to, currency, params.userId),
    ]);
    const totalGross = items.reduce((sum, item) => sum + item.totalGross, 0);

    return {
      items,
      totalGross: Math.round(totalGross * 100) / 100,
      currency,
      unconverted,
      from: params.from.toISOString().slice(0, 10),
      to: params.to.toISOString().slice(0, 10),
    };
  }

  async getByCountry(params: { from: Date; to: Date; userId?: string }): Promise<BillingStatisticsByCountryDto> {
    const currency = this.fx.functionalCurrency();
    const [rows, unconverted] = await Promise.all([
      this.invoicesRepository.sumByBuyerCountryInPeriod(params.from, params.to, currency, params.userId),
      this.invoicesRepository.findUnconvertedBilledInPeriod(params.from, params.to, currency, params.userId),
    ]);
    const items = rows.map((row) => ({
      countryCode: row.countryCode,
      countryName:
        row.countryCode === 'UNKNOWN' ? 'Unknown' : (resolveCountryDisplayName(row.countryCode) ?? row.countryCode),
      totalGross: row.totalGross,
    }));
    const totalGross = items.reduce((sum, item) => sum + item.totalGross, 0);

    return {
      items,
      totalGross: Math.round(totalGross * 100) / 100,
      currency,
      unconverted,
      from: params.from.toISOString().slice(0, 10),
      to: params.to.toISOString().slice(0, 10),
    };
  }
}
