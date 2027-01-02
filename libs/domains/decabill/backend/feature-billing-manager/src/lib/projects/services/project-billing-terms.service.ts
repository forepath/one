import { CUSTOMER_CURRENCIES, type CustomerCurrenciesApi } from '@decabill/profiles-api';
import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { currencyMinorUnits, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Inject } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import { CatalogPriceTargetType, catalogPriceDecimals, roundToDecimals } from '../../constants/catalog-price.constants';
import { CatalogPricesRepository } from '../../repositories/catalog-prices.repository';
import { CurrencyPriceUnavailableException } from '../../services/currency-pricing.service';
import type { ProjectEntity } from '../entities/project.entity';
import { ProjectPricingModel } from '../entities/project.enums';

/** Rate targets of a project (explicit rates per currency in `billing_catalog_prices`). */
export const PROJECT_RATE_TARGET_TYPES = [
  CatalogPriceTargetType.PROJECT_HOURLY_RATE,
  CatalogPriceTargetType.PROJECT_TRAVEL_KM,
  CatalogPriceTargetType.PROJECT_TRAVEL_HOUR,
] as const;

export type ProjectRateTargetType = (typeof PROJECT_RATE_TARGET_TYPES)[number];

/** Explicit rates of one project per rate target, as stored. */
export type ProjectRatePrices = Record<ProjectRateTargetType, Array<{ currency: string; amount: number }>>;

/**
 * The pricing of a project in the currency it is billed in. Base amounts (`currency` of the project) are used as they
 * are when both currencies are equal; otherwise an explicit rate in the billing currency wins and the rest is converted
 * at `fxRate` (frozen by the first bill, today's rate before).
 */
export interface ProjectBillingTerms {
  /** Billing currency (ISO 4217). */
  currency: string;
  /** Base currency of the project's own fields. */
  baseCurrency: string;
  /** True once the first bill froze the billing currency and its rate. */
  frozen: boolean;
  /** Units of `currency` per 1 unit of `baseCurrency` (1 when equal). */
  fxRate: number;
  fxRateDate: string;
  hourlyRateNet: number;
  travelPricePerKmNet: number | null;
  travelPricePerHourNet: number | null;
  /** Maximum / fixed price in the billing currency; null for `hourly`. */
  priceLimitNet: number | null;
  /** Net amount already invoiced for time (stored in the billing currency since the first bill). */
  billedAmountNet: number;
}

/** Terms of a project whose billing currency cannot be resolved yet (no exchange rate). */
export interface ProjectBillingTermsResult {
  terms: ProjectBillingTerms | null;
  /** Billing currency that would apply (the customer's) when `terms` is null. */
  currency: string;
}

@Injectable()
export class ProjectBillingTermsService {
  constructor(
    private readonly catalogPrices: CatalogPricesRepository,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    @Inject(CUSTOMER_CURRENCIES) private readonly customerCurrency: CustomerCurrenciesApi,
  ) {}

  /** Explicit rates of a project per rate target. */
  async ratePrices(projectId: string): Promise<ProjectRatePrices> {
    return (await this.ratePricesMany([projectId])).get(projectId) ?? emptyRatePrices();
  }

  /** Explicit rates of many projects (three queries). */
  async ratePricesMany(projectIds: string[]): Promise<Map<string, ProjectRatePrices>> {
    const out = new Map<string, ProjectRatePrices>();

    for (const type of PROJECT_RATE_TARGET_TYPES) {
      for (const row of await this.catalogPrices.findForTargets(type, projectIds)) {
        const prices = out.get(row.targetId) ?? emptyRatePrices();

        prices[type].push({ currency: row.currency, amount: Number(row.amount) });
        out.set(row.targetId, prices);
      }
    }

    return out;
  }

  /**
   * Terms of a project in its billing currency.
   *
   * @throws CurrencyPriceUnavailableException (400) when the currency is not frozen yet, differs from the base currency
   *   and no exchange rate (at most 14 days old) exists.
   */
  async resolve(project: ProjectEntity, options: { date?: Date } = {}): Promise<ProjectBillingTerms> {
    const [result] = await this.resolveMany([project], options);

    if (!result?.terms) {
      throw new CurrencyPriceUnavailableException(result?.currency ?? 'EUR', toBookingDate(options.date ?? null));
    }

    return result.terms;
  }

  /** Terms of many projects; `terms` is null for projects without an exchange rate into their billing currency. */
  async resolveMany(projects: ProjectEntity[], options: { date?: Date } = {}): Promise<ProjectBillingTermsResult[]> {
    if (projects.length === 0) {
      return [];
    }

    const date = toBookingDate(options.date ?? null);
    const unfrozenUsers = [...new Set(projects.filter((p) => !p.billingCurrency).map((p) => p.userId))];
    const customerCurrencies =
      unfrozenUsers.length > 0 ? await this.customerCurrency.resolveMany(unfrozenUsers) : new Map<string, string>();
    const needsPrices = projects.filter(
      (p) => normalizeCurrency(p.billingCurrency ?? customerCurrencies.get(p.userId)) !== normalizeCurrency(p.currency),
    );
    const prices = needsPrices.length > 0 ? await this.ratePricesMany(needsPrices.map((p) => p.id)) : new Map();
    const rates = new Map<string, Promise<number | null>>();
    const rateOf = (to: string, from: string): Promise<number | null> => {
      const key = `${to}|${from}`;
      let lookup = rates.get(key);

      if (!lookup) {
        lookup = this.fx.findRate(to, date, from).then((rate) => (rate ? rate.rate : null));
        rates.set(key, lookup);
      }

      return lookup;
    };

    return await Promise.all(
      projects.map(async (project) => {
        const baseCurrency = normalizeCurrency(project.currency);
        const frozen = !!project.billingCurrency;
        const currency = normalizeCurrency(frozen ? project.billingCurrency : customerCurrencies.get(project.userId));
        let fxRate: number | null;
        let fxRateDate = date;

        if (currency === baseCurrency) {
          fxRate = 1;
        } else if (frozen) {
          fxRate = Number(project.billingFxRate) || null;
          fxRateDate = project.billingFxRateDate ? toBookingDate(project.billingFxRateDate) : date;
        } else {
          fxRate = await rateOf(currency, baseCurrency);
        }

        if (!fxRate) {
          return { terms: null, currency };
        }

        return {
          currency,
          terms: buildTerms(project, currency, baseCurrency, frozen, fxRate, fxRateDate, prices.get(project.id)),
        };
      }),
    );
  }
}

export function emptyRatePrices(): ProjectRatePrices {
  return {
    [CatalogPriceTargetType.PROJECT_HOURLY_RATE]: [],
    [CatalogPriceTargetType.PROJECT_TRAVEL_KM]: [],
    [CatalogPriceTargetType.PROJECT_TRAVEL_HOUR]: [],
  };
}

function buildTerms(
  project: ProjectEntity,
  currency: string,
  baseCurrency: string,
  frozen: boolean,
  fxRate: number,
  fxRateDate: string,
  prices: ProjectRatePrices | undefined,
): ProjectBillingTerms {
  const same = currency === baseCurrency;
  const rate = (type: ProjectRateTargetType, base: number | string | null | undefined): number | null => {
    if (base == null) {
      return null;
    }

    if (same) {
      return Number(base);
    }

    const explicit = prices?.[type].find((price) => price.currency === currency);

    return explicit ? explicit.amount : roundToDecimals(Number(base) * fxRate, catalogPriceDecimals(type, currency));
  };
  const model = project.pricingModel ?? ProjectPricingModel.HOURLY;
  const limit =
    project.priceLimitNet != null && model !== ProjectPricingModel.HOURLY ? Number(project.priceLimitNet) : null;

  return {
    currency,
    baseCurrency,
    frozen,
    fxRate,
    fxRateDate,
    hourlyRateNet: rate(CatalogPriceTargetType.PROJECT_HOURLY_RATE, project.hourlyRateNet) ?? 0,
    travelPricePerKmNet: rate(CatalogPriceTargetType.PROJECT_TRAVEL_KM, project.travelPricePerKmNet),
    travelPricePerHourNet: rate(CatalogPriceTargetType.PROJECT_TRAVEL_HOUR, project.travelPricePerHourNet),
    priceLimitNet: limit === null ? null : same ? limit : roundToDecimals(limit * fxRate, currencyMinorUnits(currency)),
    billedAmountNet: Number(project.billedAmountNet ?? 0),
  };
}

/**
 * The project with its prices in the billing currency (for the existing pricing helpers, which read the entity
 * fields). Never saved.
 */
export function projectInBillingTerms(project: ProjectEntity, terms: ProjectBillingTerms): ProjectEntity {
  return Object.assign(Object.create(Object.getPrototypeOf(project)) as ProjectEntity, project, {
    currency: terms.currency,
    hourlyRateNet: terms.hourlyRateNet,
    travelPricePerKmNet: terms.travelPricePerKmNet,
    travelPricePerHourNet: terms.travelPricePerHourNet,
    priceLimitNet: terms.priceLimitNet,
    billedAmountNet: terms.billedAmountNet,
  });
}
