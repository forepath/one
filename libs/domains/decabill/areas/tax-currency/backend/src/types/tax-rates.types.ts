import type { TaxCategory, TaxMode } from '@decabill/tax-currency-api';

export interface ResolveTaxRateParams {
  countryCode?: string | null;
  taxCategory: TaxCategory;
  taxMode: TaxMode;
  /** When true, non_eu_issuer_eu_b2b charges customer-country VAT instead of 0. */
  forceChargeNonEuIssuerEuB2b?: boolean;
}
