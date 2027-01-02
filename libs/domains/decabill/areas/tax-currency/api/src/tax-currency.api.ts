import type { CatalogPriceTargetType } from './constants/catalog-price.constants';
import type {
  CatalogPriceDto,
  CatalogPriceViewItem,
  CatalogPriceViews,
  CurrencyPrice,
  CurrencyPricingBatchOptions,
  CurrencyPricingItem,
  CurrencyPricingOptions,
} from './types/catalog-prices.types';
import type {
  ExchangeRate,
  ExchangeRateFilter,
  ExchangeRatePage,
  FxBatch,
  FxConversion,
  FxRate,
} from './types/exchange-rates.types';
import type { OssNetAmount, OssThresholdDecision } from './types/oss-threshold.types';
import type { ComputeLinesOptions, InvoiceTotals, LineItemInput } from './types/tax-calculation.types';
import type { ResolvedInvoiceTaxContext } from './types/tax-treatment.types';
import type { VatIdCheck, VatIdValidationResult } from './types/vat-ids.types';

/**
 * Exchange rates: the latest rate on or before a day, at most 14 days old. A manual rate wins over the one of the
 * European Central Bank of the same day. On the server `Manager` is the `EntityManager`, to read in a transaction.
 */
export interface ExchangeRatesApi<Manager = unknown> {
  /** Currency the current tenant keeps its books in. */
  functionalCurrency(): string;
  /** Into the functional currency. Fails without a rate. */
  convert(amount: number, currency: string, date: string, manager?: Manager): Promise<FxConversion>;
  /** Units of `currency` per 1 functional currency. Fails without a rate. */
  getRate(currency: string, date: string, manager?: Manager): Promise<FxRate>;
  /** Units of `currency` per 1 `target`, which is the functional currency by default. */
  findRate(currency: string, date: string, target?: string, manager?: Manager): Promise<FxRate | null>;
  /** Converts many amounts into `target`, which is the functional currency by default. */
  batch(target?: string, manager?: Manager): FxBatch;
  listRates(filter: ExchangeRateFilter): Promise<ExchangeRatePage>;
  /** Units of `currency` per 1 EUR. Replaces the manual rate of that day. */
  setManualRate(currency: string, rateDate: string, rate: number, userId: string | null): Promise<ExchangeRate>;
  /** Fetches the rates of the European Central Bank and returns how many were stored. */
  fetchEcbRates(): Promise<number>;
}

/** VAT of invoice lines. */
export interface TaxCalculationApi {
  computeLines(inputs: LineItemInput[], options?: ComputeLinesOptions): InvoiceTotals;
}

/** Which VAT rules apply to an invoice. */
export interface TaxContextApi {
  resolveForUser(userId: string): Promise<ResolvedInvoiceTaxContext>;
  /** Domestic VAT of the issuer, for prices without a customer. */
  resolveIssuerDefault(): Promise<ResolvedInvoiceTaxContext>;
}

/**
 * Cross-border sales to consumers in the EU. Above the threshold of a year, the VAT of the customer country applies
 * (One Stop Shop).
 */
export interface OssThresholdApi {
  recordCrossBorderB2cNet(params: OssNetAmount & { at?: Date }): Promise<OssThresholdDecision>;
  /** Takes back an invoice that was recorded. `at` is the day it was issued. */
  reverseCrossBorderB2cNet(params: OssNetAmount & { at: Date }): Promise<void>;
}

export interface VatIdsApi {
  /** Checks a VAT id, or asks for a check later when the service of the tax authorities does not answer. */
  validateOnProfileChange(params: {
    profileId: string;
    userId: string;
    vatId: string | null | undefined;
    country?: string | null;
  }): Promise<VatIdValidationResult>;
  validateAsync(check: VatIdCheck): Promise<VatIdValidationResult>;
  markValidatedByAdmin(vatId: string | null | undefined): VatIdValidationResult;
}

/**
 * Prices that somebody set by hand for an item in another currency than its own. Writing checks that the item belongs
 * to the current tenant. On the server `Manager` is the `EntityManager`, to take part in a transaction.
 */
export interface CatalogPricesApi<Manager = unknown> {
  list(targetType: CatalogPriceTargetType, targetId: string): Promise<CatalogPriceDto[]>;
  /** By target id. Does not check the tenant, so that jobs can use it. Without `currency` all of them. */
  listForTargets(
    targetType: CatalogPriceTargetType,
    targetIds: string[],
    currency?: string,
    manager?: Manager,
  ): Promise<Map<string, CatalogPriceDto[]>>;
  set(
    targetType: CatalogPriceTargetType,
    targetId: string,
    currency: string,
    amount: number,
    manager?: Manager,
  ): Promise<CatalogPriceDto>;
  /** Removes the prices that are not in the list. `baseCurrency` is the currency of the item itself. */
  replaceAll(
    targetType: CatalogPriceTargetType,
    targetId: string,
    prices: CatalogPriceDto[],
    manager?: Manager,
    baseCurrency?: string,
  ): Promise<CatalogPriceDto[]>;
  /** Answers 404 when there is none. */
  delete(targetType: CatalogPriceTargetType, targetId: string, currency: string, manager?: Manager): Promise<void>;
  /** For items that are deleted. */
  deleteForTarget(targetType: CatalogPriceTargetType, targetId: string, manager?: Manager): Promise<void>;
  /** Answers 400 for an unknown currency, a negative amount or too many decimal places. */
  validatePrice(
    targetType: CatalogPriceTargetType,
    currency: string,
    amount: number,
    baseCurrency?: string,
  ): CatalogPriceDto;
}

/** What an item costs in a currency: the price set by hand, or else the one in EUR at the rate of the day. */
export interface CurrencyPricingApi<Manager = unknown> {
  /** Fails without a rate. `targetId` is null for amounts that cannot have a price of their own. */
  price(
    targetType: CatalogPriceTargetType,
    targetId: string | null,
    eurAmount: number,
    currency: string | null | undefined,
    options?: CurrencyPricingOptions<Manager>,
  ): Promise<CurrencyPrice>;
  /** In the order of `items`. With `allowMissing`, an item without a rate is null. */
  priceMany(
    targetType: CatalogPriceTargetType,
    items: CurrencyPricingItem[],
    currency: string | null | undefined,
    options: CurrencyPricingBatchOptions<Manager> & { allowMissing: true },
  ): Promise<Array<CurrencyPrice | null>>;
  priceMany(
    targetType: CatalogPriceTargetType,
    items: CurrencyPricingItem[],
    currency: string | null | undefined,
    options?: CurrencyPricingBatchOptions<Manager>,
  ): Promise<CurrencyPrice[]>;
  convert(
    amount: number,
    from: string | null | undefined,
    to: string | null | undefined,
    targetType: CatalogPriceTargetType,
    options?: CurrencyPricingOptions<Manager>,
  ): Promise<CurrencyPrice>;
  /** For amounts that are not the price of an item. */
  deriveFromEur(
    eurAmount: number,
    currency: string | null | undefined,
    options?: CurrencyPricingOptions<Manager> & { decimals?: number },
  ): Promise<CurrencyPrice>;
}

/** Prices per currency for the editors of staff. */
export interface CatalogPriceViewsApi {
  /** By target id. `inUse` are the currencies to show, by default those of the customers of the tenant. */
  forTargets(
    targetType: CatalogPriceTargetType,
    items: CatalogPriceViewItem[],
    inUse?: string[],
  ): Promise<Map<string, CatalogPriceViews>>;
  forTarget(
    targetType: CatalogPriceTargetType,
    targetId: string,
    eurAmount: number | null,
    inUse?: string[],
  ): Promise<CatalogPriceViews>;
  /** Answers 400 for a wrong price, or a currency that is listed twice. */
  validateInput(
    targetType: CatalogPriceTargetType,
    prices: CatalogPriceDto[] | null | undefined,
    baseCurrency?: string,
  ): CatalogPriceDto[];
  /** `undefined` keeps the prices, `null` removes them. */
  save(
    targetType: CatalogPriceTargetType,
    targetId: string,
    prices: CatalogPriceDto[] | null | undefined,
    baseCurrency?: string,
  ): Promise<void>;
  /** For items that are deleted, with their prices for own cloud accounts. */
  deleteForTargets(targetType: CatalogPriceTargetType, targetIds: Array<string | null | undefined>): Promise<void>;
}

/** Limits and fees that are defined in EUR, for documents in any currency. Without a rate, amounts stay as they are. */
export interface EurLimitsApi<Manager = unknown> {
  toEurForComparison(amount: number, currency: string | null | undefined, context?: string): Promise<number>;
  /** Uses the rates that {@link prime} loaded. */
  toEurForComparisonSync(amount: number, currency: string | null | undefined, context?: string): number;
  prime(currencies: Iterable<string | null | undefined>): Promise<void>;
  meetsMinCheckoutPayment(amount: number, currency: string | null | undefined): Promise<boolean>;
  meetsMinCheckoutPaymentSync(amount: number, currency: string | null | undefined): boolean;
  /** The smallest amount that can be paid, rounded up. */
  minCheckoutPaymentIn(currency: string | null | undefined): Promise<number>;
  /** At the rate of `date`. Null without one, so that the caller leaves out the fee. */
  eurToCurrency(
    eurAmount: number,
    currency: string | null | undefined,
    date: string,
    manager?: Manager,
  ): Promise<number | null>;
}
