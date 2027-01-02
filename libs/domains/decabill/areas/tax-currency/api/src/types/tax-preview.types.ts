import type { TaxCategory } from '../constants/tax-category.constants';

export interface TaxPreviewLineItem {
  description?: string;
  quantity: number;
  unitPriceNet: number;
  taxCategory?: TaxCategory;
}

export interface TaxPreviewRequest {
  /** Customer whose VAT applies. Without one, the domestic VAT of the issuer. */
  userId?: string;
  lineItems?: TaxPreviewLineItem[];
}

export interface TaxPreviewRates {
  standard: number;
  reduced: number;
}

export interface TaxPreviewLine {
  description: string;
  quantity: number;
  unitPriceNet: number;
  taxCategory: TaxCategory;
  taxRate: number;
  lineNet: number;
  lineTax: number;
  lineGross: number;
}

export interface TaxPreviewResponse {
  taxMode: string;
  taxCountryCode: string;
  chargeVat: boolean;
  taxNote: string | null;
  einvoiceTaxCategoryCode: string;
  rates: TaxPreviewRates;
  subtotalNet?: number;
  taxTotal?: number;
  totalGross?: number;
  lines?: TaxPreviewLine[];
}
