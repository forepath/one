import {
  CURRENCY_USAGE,
  type CurrencyUsageApi,
  type ExchangeRateCurrencyStatus,
  type ExchangeRatesOverview,
  type PublicExchangeRates,
} from '@decabill/tax-currency-api';
import { TENANT_VIEWS, type TenantViewsApi } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { parseConfiguredTenants } from '@forepath/shared/backend/util-http-context';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { DEFAULT_CURRENCY, isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { ForbiddenException, Inject, Injectable } from '@nestjs/common';

import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';
import { ExchangeRatesRepository } from '../repositories/exchange-rates.repository';

import { ExchangeRatesService } from './exchange-rates.service';

const isoToday = (): string => new Date().toISOString().slice(0, 10);

/**
 * What people see of the rates. They apply to the whole installation, so only a tenant on TENANTS_ALLOW_GLOBAL_VIEWS
 * may change them, or the only configured tenant.
 */
@Injectable()
export class ExchangeRateOverviewService {
  constructor(
    private readonly rates: ExchangeRatesRepository,
    private readonly fx: ExchangeRatesService,
    @Inject(CURRENCY_USAGE) private readonly usage: CurrencyUsageApi,
    @Inject(TENANT_VIEWS) private readonly tenantViews: TenantViewsApi,
    @Inject(TAX_CURRENCY_SETTINGS.token) private readonly settings: SettingsOf<typeof TAX_CURRENCY_SETTINGS>,
  ) {}

  /** Whether the tenant of the request may change the rates. */
  canEdit(): boolean {
    return this.tenantViews.isGlobalViewsAllowed(getRequiredTenantId()) || parseConfiguredTenants().length <= 1;
  }

  assertCanEdit(): void {
    if (!this.canEdit()) {
      throw new ForbiddenException(
        'Exchange rates apply to every tenant and can only be changed by a tenant on TENANTS_ALLOW_GLOBAL_VIEWS',
      );
    }
  }

  async overview(today = isoToday()): Promise<ExchangeRatesOverview> {
    const functionalCurrency = this.fx.functionalCurrency();
    const rows = await this.usage.listTenantDocumentCurrencies(getRequiredTenantId());
    const counts = new Map<string, number>();

    for (const row of rows) {
      const currency = String(row.currency).trim().toUpperCase();

      if (/^[A-Z]{3}$/.test(currency) && currency !== 'EUR') {
        counts.set(currency, (counts.get(currency) ?? 0) + Number(row.count ?? 0));
      }
    }

    if (functionalCurrency !== 'EUR' && !counts.has(functionalCurrency)) {
      counts.set(functionalCurrency, 0);
    }

    const currencies: ExchangeRateCurrencyStatus[] = [];

    for (const currency of [...counts.keys()].sort()) {
      const rate = await this.fx.findRate(currency, today, 'EUR');

      currencies.push({
        currency,
        documentCount: counts.get(currency) ?? 0,
        rate: rate?.rate ?? null,
        rateDate: rate?.rateDate ?? null,
        source: rate?.source ?? null,
        hasCurrentRate: rate !== null,
      });
    }

    return {
      functionalCurrency,
      currencies,
      missingCurrencies: currencies.filter((c) => !c.hasCurrentRate).map((c) => c.currency),
      latestEcbRateDate: await this.rates.findLatestEcbDate(),
      canEdit: this.canEdit(),
    };
  }

  /** For websites, which convert their prices in EUR: public rates, and of the tenant only its default currency. */
  async getPublicRates(today = isoToday()): Promise<PublicExchangeRates> {
    const rates = (await this.rates.listCurrent(today)).filter(
      ({ currency, rate }) => currency !== 'EUR' && isKnownCurrency(currency) && rate > 0,
    );
    const defaultCurrency = normalizeCurrency(this.settings.defaultCurrency, DEFAULT_CURRENCY);

    return {
      base: 'EUR',
      defaultCurrency: isKnownCurrency(defaultCurrency) ? defaultCurrency : DEFAULT_CURRENCY,
      rates: [{ currency: 'EUR', rate: 1, rateDate: today }, ...rates],
    };
  }
}
