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
