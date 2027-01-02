import type { TaxCategory } from '../constants/tax-category.constants';

import type { TaxTreatmentResult } from './tax-treatment.types';

export interface LineItemInput {
  description: string;
  quantity: number;
  unitPriceNet: number;
  taxCategory?: TaxCategory;
  /** When set, overrides catalog rates (used for supplier custom VAT). */
  taxRate?: number;
  /** Article position: issuing the invoice raises an inventory withdrawal request. */
  inventoryArticleId?: string | null;
  /** Cost accounting only (never on customer documents): billed service plan / addon, explicit cost center. */
  servicePlanId?: string | null;
  addonId?: string | null;
  costCenterId?: string | null;
  /** Kind of a generated line (`shipping`); unset for regular lines. */
  lineKind?: string | null;
}

export interface ComputedLineItem {
  description: string;
  quantity: number;
  unitPriceNet: number;
  taxCategory: TaxCategory;
  taxRate: number;
  lineNet: number;
  lineTax: number;
  lineGross: number;
}

export interface InvoiceTotals {
  subtotalNet: number;
  taxTotal: number;
  totalGross: number;
  lines: ComputedLineItem[];
  taxBreakdown: { taxCategory: TaxCategory; taxRate: number; taxAmount: number }[];
  taxTreatment?: TaxTreatmentResult;
  resolvedTaxRate?: number;
}

export interface ComputeLinesOptions {
  taxTreatment?: TaxTreatmentResult;
  forceChargeNonEuIssuerEuB2b?: boolean;
}
