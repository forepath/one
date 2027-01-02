import { TaxCategory, type LineItemInput } from '@decabill/tax-currency-api';

import type { SupplierInvoiceLineItemDto } from '../dto/supplier-invoice.dto';

export function mapSupplierInvoiceLineItemsToInputs(items: SupplierInvoiceLineItemDto[]): LineItemInput[] {
  return items.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    unitPriceNet: item.unitPriceNet,
    taxCategory: item.taxCategory ?? TaxCategory.STANDARD,
    taxRate: item.taxRate,
  }));
}
