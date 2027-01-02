import {
  BOOKS,
  type BooksApi,
  type ExchangeRate,
  type ExchangeRateFilter,
  type ExchangeRatePage,
  type ExchangeRatesApi,
  type FxBatch,
  type FxConversion,
  type FxRate,
} from '@decabill/tax-currency-api';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { addDays } from '@forepath/shared/shared/util-iso-dates';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { EcbRatesClient } from '../clients/ecb-rates.client';
import { MAX_RATE_AGE_DAYS } from '../constants/exchange-rates.constants';
import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';
import { ExchangeRatesRepository } from '../repositories/exchange-rates.repository';
import { createFxBatch } from '../utils/fx-batch.utils';

import { ExchangeRateNoticesService } from './exchange-rate-notices.service';

/**
 * Exchange rates. A scheduled job fetches the euro reference rates of the European Central Bank, and a manual rate
 * replaces the one of the same day. Conversions use the latest rate on or before their day, at most 14 days old.
 */
@Injectable()
export class ExchangeRatesService implements ExchangeRatesApi<EntityManager> {
  constructor(
    private readonly rates: ExchangeRatesRepository,
    private readonly ecb: EcbRatesClient,
    private readonly notices: ExchangeRateNoticesService,
    @Inject(BOOKS) private readonly books: BooksApi,
    @Inject(TAX_CURRENCY_SETTINGS.token) private readonly settings: SettingsOf<typeof TAX_CURRENCY_SETTINGS>,
  ) {}

  functionalCurrency(): string {
    return (this.books.functionalCurrency() || 'EUR').trim().toUpperCase();
  }

  async convert(amount: number, currency: string, date: string, manager?: EntityManager): Promise<FxConversion> {
    const cur = currency.toUpperCase();

    if (cur === this.functionalCurrency()) {
      return { rate: 1, functionalAmount: amount, rateDate: date, source: 'identity' };
    }

    const rate = await this.getRate(cur, date, manager);

    return {
      rate: rate.rate,
      functionalAmount: Math.round((amount / rate.rate) * 100) / 100,
      rateDate: rate.rateDate,
      source: rate.source,
    };
  }

  /** Rate as units of `currency` per 1 functional currency (cross rate over EUR when the functional currency isn't EUR). */
  async getRate(currency: string, date: string, manager?: EntityManager): Promise<FxRate> {
    const rate = await this.findRate(currency, date, this.functionalCurrency(), manager);

    if (!rate) {
      throw new BadRequestException(`No exchange rate for ${currency.toUpperCase()} on or before ${date}`);
    }

    return rate;
  }

  /**
   * Units of `currency` per 1 `target` on `date` (latest rate on or before it, at most 14 days old; cross rate over
   * EUR), or `null` when there is none. `target` defaults to the functional currency of the current tenant.
   */
  async findRate(currency: string, date: string, target?: string, manager?: EntityManager): Promise<FxRate | null> {
    const cur = currency.trim().toUpperCase();
    const to = (target ?? this.functionalCurrency()).trim().toUpperCase();

    if (cur === to) {
      return { rate: 1, rateDate: date, source: 'ecb' };
    }

    const perEur = await this.lookupPerEur(cur, date, manager);
    const targetPerEur = perEur ? await this.lookupPerEur(to, date, manager) : null;

    if (!perEur || !targetPerEur) {
      return null;
    }

    if (to === 'EUR') {
      return perEur;
    }

    return {
      rate: Math.round((perEur.rate / targetPerEur.rate) * 1e8) / 1e8,
      rateDate: perEur.rateDate < targetPerEur.rateDate ? perEur.rateDate : targetPerEur.rateDate,
      source: perEur.source === 'manual' || targetPerEur.source === 'manual' ? 'manual' : 'ecb',
    };
  }

  batch(target?: string, manager?: EntityManager): FxBatch {
    const currency = (target ?? this.functionalCurrency()).trim().toUpperCase();

    return createFxBatch(currency, (from, date) => this.findRate(from, date, currency, manager));
  }

  async listRates(filter: ExchangeRateFilter): Promise<ExchangeRatePage> {
    return await this.rates.listPage(filter);
  }

  async setManualRate(currency: string, rateDate: string, rate: number, userId: string | null): Promise<ExchangeRate> {
    const cur = currency.toUpperCase();

    if (!/^[A-Z]{3}$/.test(cur) || cur === 'EUR') {
      throw new BadRequestException('Currency must be a 3-letter ISO code other than EUR');
    }

    if (!Number.isFinite(rate) || rate <= 0 || rate > 1e7) {
      throw new BadRequestException('Rate must be a positive number');
    }

    const stored = await this.rates.saveManual(cur, rateDate, rate, userId);

    this.notices.announceChange();

    return stored;
  }

  /** The first time it also fetches the last 90 days, so that recent documents can be converted. */
  async fetchEcbRates(): Promise<number> {
    if (this.settings.fxSource !== 'ecb') return 0;

    const fetched = await this.ecb.fetchRates(!(await this.rates.hasEcbRates()));

    await this.rates.saveEcb(fetched);

    if (fetched.length > 0) this.notices.announceChange();

    return fetched.length;
  }

  private async lookupPerEur(currency: string, date: string, manager?: EntityManager): Promise<FxRate | null> {
    if (currency === 'EUR') return { rate: 1, rateDate: date, source: 'ecb' };

    const latest = await this.rates.findLatest(currency, date, manager);

    return latest && latest.rateDate >= addDays(date, -MAX_RATE_AGE_DAYS)
      ? { rate: Number(latest.rate), rateDate: latest.rateDate, source: latest.source }
      : null;
  }
}
