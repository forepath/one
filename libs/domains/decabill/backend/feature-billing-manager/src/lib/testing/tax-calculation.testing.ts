import { type ComputedLineItem, type TaxCalculationApi, TaxCategory } from '@decabill/tax-currency-api';

const round = (value: number): number => Math.round(value * 100) / 100;

/** Amounts as in Germany: 19 and 7 percent, and nothing for treatments without VAT. */
export const germanTaxCalculation: TaxCalculationApi = {
  computeLines: (inputs, options) => {
    const treatment = options?.taxTreatment;
    const lines = inputs.map((input): ComputedLineItem => {
      const taxCategory = input.taxCategory ?? TaxCategory.STANDARD;
      const taxRate =
        treatment && !treatment.chargeVat ? 0 : (input.taxRate ?? (taxCategory === TaxCategory.REDUCED ? 7 : 19));
      const lineNet = round(input.quantity * input.unitPriceNet);
      const lineTax = round(lineNet * (taxRate / 100));

      return {
        description: input.description,
        quantity: input.quantity,
        unitPriceNet: input.unitPriceNet,
        taxCategory,
        taxRate,
        lineNet,
        lineTax,
        lineGross: round(lineNet + lineTax),
      };
    });
    const subtotalNet = round(lines.reduce((sum, line) => sum + line.lineNet, 0));
    const taxTotal = round(lines.reduce((sum, line) => sum + line.lineTax, 0));
    const rates = [...new Map(lines.map((line) => [`${line.taxCategory}:${line.taxRate}`, line])).values()];

    return {
      subtotalNet,
      taxTotal,
      totalGross: round(subtotalNet + taxTotal),
      lines,
      taxBreakdown: rates.map(({ taxCategory, taxRate }) => ({
        taxCategory,
        taxRate,
        taxAmount: round(
          lines
            .filter((line) => line.taxCategory === taxCategory && line.taxRate === taxRate)
            .reduce((sum, line) => sum + line.lineTax, 0),
        ),
      })),
      taxTreatment: treatment,
      resolvedTaxRate: lines[0]?.taxRate ?? 0,
    };
  },
};
