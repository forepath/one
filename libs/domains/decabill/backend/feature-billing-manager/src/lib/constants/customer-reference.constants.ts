/** Owners of reference documents (uploaded files backing a reference). */
export enum ReferenceDocumentOwner {
  /** A customer reference registry entry (e.g. the signed purchase order PDF). */
  CUSTOMER_REFERENCE = 'customer_reference',
  /** A supplier invoice (supporting documents next to the invoice document: delivery note, our purchase order). */
  SUPPLIER_INVOICE = 'supplier_invoice',
}

/** Default maximum size of one reference document (override: `BILLING_REFERENCE_DOCUMENT_MAX_BYTES`). */
export const REFERENCE_DOCUMENT_DEFAULT_MAX_BYTES = 15 * 1024 * 1024;

/** Maximum number of reference documents per owner. */
export const REFERENCE_DOCUMENT_MAX_PER_OWNER = 10;

/** Maximum number of reference documents of one customer across all their references. */
export const REFERENCE_DOCUMENT_MAX_PER_CUSTOMER = 200;

/** Content types accepted for reference documents (detected from the file content, never from the client). */
export const REFERENCE_DOCUMENT_CONTENT_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/xml',
]);

export function referenceDocumentMaxBytes(): number {
  const configured = Number(process.env.BILLING_REFERENCE_DOCUMENT_MAX_BYTES);

  return Number.isFinite(configured) && configured > 0 ? configured : REFERENCE_DOCUMENT_DEFAULT_MAX_BYTES;
}
