import { type CurrencyPrice, EMPLOYEE_RATES, type EmployeeRatesApi } from '@decabill/profiles-api';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import type { EmployeeProfileFieldsDto } from '../dto/employee-profile.dto';
import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import type { EmployeeRateChange } from '../types/employee-rate-change.types';
import { isSameCurrencyPrices } from '../utils/currency-prices.utils';

/** What an hour of an employee costs, in its own and in other currencies. */
@Injectable()
export class EmployeeRatesService {
  constructor(@Inject(EMPLOYEE_RATES) private readonly rates: EmployeeRatesApi) {}

  /** What a request changes. Without a currency it is the one of the accounting. */
  toChange(dto: EmployeeProfileFieldsDto, existing: EmployeeProfileEntity | null): EmployeeRateChange {
    const currency = normalizeCurrency(
      dto.hourlyCostRateCurrency ?? existing?.hourlyCostRateCurrency ?? this.rates.functionalCurrency(),
    );

    if ([dto.hourlyCostRateNet, dto.hourlyCostRateCurrency, dto.hourlyCostRatePrices].every((v) => v === undefined)) {
      return { touched: false, columns: {}, currency };
    }

    const stored = existing?.hourlyCostRateNet != null ? Number(existing.hourlyCostRateNet) : null;
    const net = dto.hourlyCostRateNet === undefined ? stored : dto.hourlyCostRateNet;

    // Without a rate there are none in other currencies either.
    if (net === null) {
      return {
        touched: true,
        columns: { hourlyCostRateNet: null, hourlyCostRateCurrency: null },
        prices: [],
        currency,
      };
    }

    this.assertPrices(dto.hourlyCostRatePrices ?? [], currency);

    return {
      touched: true,
      columns: { hourlyCostRateNet: net, hourlyCostRateCurrency: currency },
      prices: dto.hourlyCostRatePrices,
      currency,
    };
  }

  async isDifferent(change: EmployeeRateChange, existing: EmployeeProfileEntity): Promise<boolean> {
    if (!change.touched) return false;

    const { columns, prices } = change;
    const stored = existing.hourlyCostRateNet != null ? Number(existing.hourlyCostRateNet) : null;

    return (
      (columns.hourlyCostRateNet ?? null) !== stored ||
      (columns.hourlyCostRateCurrency ?? null) !== (existing.hourlyCostRateCurrency ?? null) ||
      (prices !== undefined && !isSameCurrencyPrices(await this.rates.listRates(existing.id), prices))
    );
  }

  async save(profileId: string, { touched, prices, currency }: EmployeeRateChange): Promise<void> {
    if (!touched) return;

    if (prices !== undefined) {
      await this.rates.replaceRates(profileId, prices, currency);

      return;
    }

    // The currency of the rate itself needs no second one.
    await this.rates.deleteRate(profileId, currency).catch(() => undefined);
  }

  async list(profileId: string): Promise<CurrencyPrice[]> {
    return await this.rates.listRates(profileId);
  }

  async deleteAll(profileId: string): Promise<void> {
    await this.rates.deleteAllRates(profileId);
  }

  /** Hours without a rate get one. Those with a rate keep it. */
  async valuePending(tenantId: string): Promise<void> {
    await this.rates.valuePendingHours(tenantId).catch(() => undefined);
  }

  async revalue(
    { tenantId, userId }: EmployeeProfileEntity,
    period: { from?: string; to?: string },
  ): Promise<{ cleared: number; valued: number }> {
    return await this.rates.revalueHours(tenantId, userId, period);
  }

  private assertPrices(prices: readonly CurrencyPrice[], baseCurrency: string): void {
    const seen = new Set<string>();

    for (const price of prices) {
      const { currency } = this.rates.validateRate(price, baseCurrency);

      if (seen.has(currency)) throw new BadRequestException(`Currency ${currency} is listed more than once`);

      seen.add(currency);
    }
  }
}
