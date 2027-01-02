import type { EinvoiceTaxCategoryCode, TaxMode } from '../constants/tax-mode.constants';
import type { TAX_NOTES } from '../constants/tax-notes.constants';

import type { CustomerKind } from './buyer-profiles.types';

export type TaxNoteLanguage = keyof typeof TAX_NOTES;

export interface TaxTreatmentResult {
  taxMode: TaxMode;
  taxCountryCode: string;
  chargeVat: boolean;
  einvoiceTaxCategoryCode: EinvoiceTaxCategoryCode;
  invoiceNoteKey: string;
  invoiceNote: string;
  issuerIsInEu: boolean;
}

/** Everything that decides about the VAT of an invoice to one customer. */
export interface ResolvedInvoiceTaxContext {
  treatment: TaxTreatmentResult;
  forceChargeNonEuIssuerEuB2b: boolean;
  buyerVatId: string | null;
  buyerCountry: string | null;
  buyerCustomerType: CustomerKind | null;
  issuerCountry: string;
  /** Whether the invoice counts toward the threshold for cross-border sales to consumers. */
  countsTowardOssLedger: boolean;
}
