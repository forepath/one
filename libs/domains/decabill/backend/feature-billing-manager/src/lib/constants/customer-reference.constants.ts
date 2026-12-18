/**
 * Customer references ("your reference" on business documents): the customer's own identifiers for an order, carried
 * from the offer / checkout through the order confirmation, subscriptions, projects and invoices into the printed and
 * structured (EN 16931) documents.
 *
 * Kinds map to EN 16931 business terms:
 * - `order`: purchase order reference (BT-13), with the customer's order date (printed only)
 * - `contract`: contract reference (BT-12)
 * - `project`: project reference (BT-11)
 * - `buyer`: buyer reference (BT-10, e.g. Leitweg-ID); overrides the customer profile value per document
 */
export enum CustomerReferenceKind {
  ORDER = 'order',
  CONTRACT = 'contract',
  PROJECT = 'project',
  BUYER = 'buyer',
}

export const CUSTOMER_REFERENCE_KINDS: readonly CustomerReferenceKind[] = Object.values(CustomerReferenceKind);

/** Maximum length of a reference value (same as the profile buyer reference, BT-10). */
export const CUSTOMER_REFERENCE_MAX_LENGTH = 64;

/** Maximum length of the optional label of a registry entry. */
export const CUSTOMER_REFERENCE_LABEL_MAX_LENGTH = 255;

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

/** Maximum number of registry entries of one customer (bounds what a customer account can store). */
export const CUSTOMER_REFERENCE_MAX_PER_CUSTOMER = 1000;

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
