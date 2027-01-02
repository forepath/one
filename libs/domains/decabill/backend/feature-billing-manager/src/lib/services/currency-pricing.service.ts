import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, Inject } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import {
  CATALOG_PRICE_MAX_DECIMALS,
  CatalogPriceTargetType,
  catalogPriceDecimals,
  roundToDecimals,
} from '../constants/catalog-price.constants';
import { CatalogPricesRepository } from '../repositories/catalog-prices.repository';

/** Where a price in a currency comes from. */
export type CurrencyPriceSource = 'eur' | 'explicit' | 'derived';

export interface CurrencyPrice {
  /** Net amount in `currency` (derived amounts rounded, see `catalogPriceDecimals`). */
  amount: number;
  /** ISO 4217 code (upper-case). */
  currency: string;
  /** `eur`: EUR price unchanged; `explicit`: price set by hand; `derived`: EUR price × ECB rate. */
  source: CurrencyPriceSource;
  /** Derived only: units of `currency` per 1 EUR. */
  rate?: number;
  /** Derived only: date of the rate used (YYYY-MM-DD). */
  rateDate?: string;
}

export interface CurrencyPricingOptions {
  /** Date of the rate (default: today in the accounting timezone). */
  date?: Date | string;
  manager?: EntityManager;
}

export interface CurrencyPricingBatchOptions extends CurrencyPricingOptions {
  /** Return `null` for items without a rate instead of throwing (lists that mark such items unavailable). */
  allowMissing?: boolean;
}

export interface CurrencyPricingItem {
  /** Catalog item id (null: no explicit price lookup, always derived). */
  targetId: string | null;
  /** Canonical EUR amount of the item. */
  eurAmount: number;
}

/**
 * Thrown when a price is needed in a currency without an explicit price and no exchange rate (EUR → currency, at most
 * 14 days old) exists. Callers that charge money must not fall back to the EUR amount.
 */
export class CurrencyPriceUnavailableException extends BadRequestException {
  constructor(
    readonly currency: string,
    readonly date: string,
  ) {
    super(`No price in ${currency} is available: no exchange rate from EUR on or before ${date}; try again later`);
  }
}

/**
 * Prices of catalog items in a customer currency: an explicit price set by hand wins, otherwise the EUR price is
 * converted at the ECB rate (EUR → currency) and rounded to the currency's minor units. EUR always returns the EUR
 * amount unchanged without touching the database (EUR-only installations behave exactly as before).
 */
@Injectable()
export class CurrencyPricingService {
  constructor(
    private readonly catalogPrices: CatalogPricesRepository,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
  ) {}

  /**
   * Price of one catalog item in `currency`.
   *
   * @param targetType which field of which kind of item is priced (also decides rounding).
   * @param targetId item id; `null` skips the explicit price lookup (ad-hoc EUR amounts such as provider costs).
   * @param eurAmount canonical EUR amount of the item.
   * @throws CurrencyPriceUnavailableException (400) when the price has to be derived and no rate exists.
   */
  async price(
    targetType: CatalogPriceTargetType,
    targetId: string | null,
    eurAmount: number,
    currency: string | null | undefined,
    options: CurrencyPricingOptions = {},
  ): Promise<CurrencyPrice> {
    const [price] = await this.priceMany(targetType, [{ targetId, eurAmount }], currency, options);

    return price as CurrencyPrice;
  }

  /**
   * Prices of many items of one type in one currency (one explicit-price query, one rate lookup). Results are in
   * input order. Without `allowMissing`, a missing rate throws `CurrencyPriceUnavailableException`.
   */
  async priceMany(
    targetType: CatalogPriceTargetType,
    items: CurrencyPricingItem[],
    currency: string | null | undefined,
    options: CurrencyPricingBatchOptions & { allowMissing: true },
  ): Promise<Array<CurrencyPrice | null>>;
  async priceMany(
    targetType: CatalogPriceTargetType,
    items: CurrencyPricingItem[],
    currency: string | null | undefined,
    options?: CurrencyPricingBatchOptions,
  ): Promise<CurrencyPrice[]>;
  async priceMany(
    targetType: CatalogPriceTargetType,
    items: CurrencyPricingItem[],
    currency: string | null | undefined,
    options: CurrencyPricingBatchOptions = {},
  ): Promise<Array<CurrencyPrice | null>> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY) {
      return items.map((item) => ({ amount: item.eurAmount, currency: DEFAULT_CURRENCY, source: 'eur' as const }));
    }

    const ids = items.map((i) => i.targetId).filter((id): id is string => !!id);
    const explicit = new Map(
      (await this.catalogPrices.findForTargets(targetType, ids, code, options.manager)).map((row) => [
        row.targetId,
        Number(row.amount),
      ]),
    );
    const decimals = catalogPriceDecimals(targetType, code);
    let rate: Awaited<ReturnType<ExchangeRatesApi['findRate']>> | undefined;
    const date = toBookingDate(options.date ?? null);
    const out: Array<CurrencyPrice | null> = [];

    for (const item of items) {
      const explicitAmount = item.targetId ? explicit.get(item.targetId) : undefined;

      if (explicitAmount !== undefined) {
        out.push({ amount: explicitAmount, currency: code, source: 'explicit' });
        continue;
      }

      if (rate === undefined) {
        rate = await this.fx.findRate(code, date, DEFAULT_CURRENCY, options.manager);
      }

      if (!rate) {
        if (options.allowMissing) {
          out.push(null);
          continue;
        }

        throw new CurrencyPriceUnavailableException(code, date);
      }

      out.push({
        amount: roundToDecimals(Number(item.eurAmount) * rate.rate, decimals),
        currency: code,
        source: 'derived',
        rate: rate.rate,
        rateDate: rate.rateDate,
      });
    }

    return out;
  }

  /**
   * Converts an amount between two currencies at the ECB cross rate of the day (`from` → `to`, both via EUR), rounded
   * to the target's catalog decimals of `targetType`. Same currency returns the amount unchanged.
   *
   * @throws CurrencyPriceUnavailableException (400) when no rate exists for either currency.
   */
  async convert(
    amount: number,
    from: string | null | undefined,
    to: string | null | undefined,
    targetType: CatalogPriceTargetType,
    options: CurrencyPricingOptions = {},
  ): Promise<CurrencyPrice> {
    const source = normalizeCurrency(from);
    const target = normalizeCurrency(to);

    if (source === target) {
      return { amount: Number(amount), currency: target, source: target === DEFAULT_CURRENCY ? 'eur' : 'explicit' };
    }

    const date = toBookingDate(options.date ?? null);
    // Units of `target` per 1 `source` (ExchangeRatesApi resolves cross rates through EUR).
    const rate = await this.fx.findRate(target, date, source, options.manager);

    if (!rate) {
      throw new CurrencyPriceUnavailableException(target === DEFAULT_CURRENCY ? source : target, date);
    }

    return {
      amount: roundToDecimals(Number(amount) * rate.rate, catalogPriceDecimals(targetType, target)),
      currency: target,
      source: 'derived',
      rate: rate.rate,
      rateDate: rate.rateDate,
    };
  }

  /**
   * Converts an EUR amount that is not a catalog price (e.g. a minimum charge) into `currency` at the ECB rate,
   * rounded to the currency's minor units (or `decimals`, at most 4). EUR returns the amount unchanged.
   *
   * @throws CurrencyPriceUnavailableException (400) when no rate exists.
   */
  async deriveFromEur(
    eurAmount: number,
    currency: string | null | undefined,
    options: CurrencyPricingOptions & { decimals?: number } = {},
  ): Promise<CurrencyPrice> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY) {
      return { amount: eurAmount, currency: DEFAULT_CURRENCY, source: 'eur' };
    }

    const date = toBookingDate(options.date ?? null);
    const rate = await this.fx.findRate(code, date, DEFAULT_CURRENCY, options.manager);

    if (!rate) {
      throw new CurrencyPriceUnavailableException(code, date);
    }

    const decimals = Math.min(
      CATALOG_PRICE_MAX_DECIMALS,
      options.decimals ?? catalogPriceDecimals(CatalogPriceTargetType.SERVICE_PLAN, code),
    );

    return {
      amount: roundToDecimals(Number(eurAmount) * rate.rate, decimals),
      currency: code,
      source: 'derived',
      rate: rate.rate,
      rateDate: rate.rateDate,
    };
  }
}
