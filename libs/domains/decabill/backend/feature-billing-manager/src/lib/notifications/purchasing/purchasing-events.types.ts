/** Our order reference / buyer reference on a supplier invoice (business identifiers for ERP matching). */
export interface SupplierInvoiceReferencePayload {
  ourOrderReference?: string | null;
  ourOrderDate?: string | null;
  buyerReference?: string | null;
}
