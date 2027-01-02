import { TaxCategory, type ComputeLinesOptions, type TaxCalculationApi } from '@decabill/tax-currency-api';

import type { PricingResult } from '../services/pricing.service';

export interface PricingPreviewWithTax extends PricingResult {
  taxTotal: number;
  totalGross: number;
  taxRate: number;
  taxCategory: TaxCategory;
}

export function enrichPricingWithTax(
  pricing: PricingResult,
  taxCategory: TaxCategory,
  taxCalculationService: TaxCalculationApi,
  computeOptions?: ComputeLinesOptions,
): PricingPreviewWithTax {
  const totals = taxCalculationService.computeLines(
    [
      {
        description: 'Subscription period',
        quantity: 1,
        unitPriceNet: pricing.totalPrice,
        taxCategory,
      },
    ],
    computeOptions,
  );

  return {
    ...pricing,
    taxTotal: totals.taxTotal,
    totalGross: totals.totalGross,
    taxRate: totals.lines[0]?.taxRate ?? 0,
    taxCategory,
  };
}
