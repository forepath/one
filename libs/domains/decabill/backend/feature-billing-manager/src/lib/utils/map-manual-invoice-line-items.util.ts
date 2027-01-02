import { TaxCategory, type LineItemInput } from '@decabill/tax-currency-api';

import type { ManualInvoiceLineItemDto } from '../dto/manual-invoice.dto';

export function mapManualInvoiceLineItemsToInputs(items: ManualInvoiceLineItemDto[]): LineItemInput[] {
  return items.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    unitPriceNet: item.unitPriceNet,
    taxCategory: item.taxCategory ?? TaxCategory.STANDARD,
    ...(item.inventoryArticleId ? { inventoryArticleId: item.inventoryArticleId } : {}),
    ...(item.costCenterId ? { costCenterId: item.costCenterId } : {}),
  }));
}
