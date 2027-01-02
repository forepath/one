import type { SupplierInvoiceReferencePayload } from './purchasing-events.types';

export function supplierInvoiceReferencePayload(
  source: SupplierInvoiceReferencePayload,
): Required<SupplierInvoiceReferencePayload> {
  return {
    ourOrderReference: source.ourOrderReference ?? null,
    ourOrderDate: source.ourOrderDate ?? null,
    buyerReference: source.buyerReference ?? null,
  };
}
