import { BOOKS, type BooksApi, CURRENCY_USAGE, type CurrencyUsageApi } from '@decabill/tax-currency-api';
import { parseConfiguredTenants, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';
import { ExchangeRatesService } from '../services/exchange-rates.service';

const isForeign = (currency: string): boolean => (currency.trim().toUpperCase() || 'EUR') !== 'EUR';

@Injectable()
export class AccountingFxRatesJob implements JobRunner<object> {
  constructor(
    private readonly rates: ExchangeRatesService,
    @Inject(BOOKS) private readonly books: BooksApi,
    @Inject(CURRENCY_USAGE) private readonly usage: CurrencyUsageApi,
    @Inject(TAX_CURRENCY_SETTINGS.token) private readonly settings: SettingsOf<typeof TAX_CURRENCY_SETTINGS>,
  ) {}

  /** Only fetched when a tenant needs them, so that an installation with euros alone calls nobody. */
  async run(): Promise<void> {
    if (this.hasTenantInNeed() || (await this.usage.needsForeignRates())) await this.rates.fetchEcbRates();
  }

  private hasTenantInNeed(): boolean {
    return parseConfiguredTenants().some((tenantId) =>
      runWithTenantId(
        tenantId,
        () =>
          this.books.isEnabled() ||
          isForeign(this.rates.functionalCurrency()) ||
          isForeign(this.settings.defaultCurrency),
      ),
    );
  }
}

/** Reference rates of the European Central Bank, published at about 16:00 on working days. */
export const accountingFxRatesJob = defineJob({
  name: 'accounting-fx-rates',
  unitName: 'accounting-fx-rates.coordinator',
  queue: 'accounting',
  schedule: { cron: '30 16 * * 1-5', setting: 'BILLING_ACCOUNTING_FX_CRON', tz: 'Europe/Berlin' },
  run: AccountingFxRatesJob,
  timeout: '5m',
});
