import type { CustomerKind, TaxNoteLanguage, VatIdValidationStatus } from '@decabill/tax-currency-api';

export interface TaxTreatmentContext {
  issuerCountry: string;
  customerCountry?: string | null;
  customerType?: CustomerKind | null;
  vatId?: string | null;
  vatIdValidationStatus?: VatIdValidationStatus | null;
  /** When true, EU B2C cross-border uses destination rates (OSS). */
  ossDestinationApplies: boolean;
  /** When true, non_eu_issuer_eu_b2b charges customer-country VAT. */
  forceChargeNonEuIssuerEuB2b?: boolean;
  /** Language of the invoice note (the document's output language); English by default. */
  language?: TaxNoteLanguage;
}
