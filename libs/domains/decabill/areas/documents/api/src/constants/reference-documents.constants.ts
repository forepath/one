/** What a reference document belongs to. */
export const ReferenceDocumentOwner = {
  /** A reference of a customer, for example with the signed purchase order. */
  CUSTOMER_REFERENCE: 'customer_reference',
  /** Delivery note or own order next to the invoice of a supplier. */
  SUPPLIER_INVOICE: 'supplier_invoice',
} as const;

export type ReferenceDocumentOwner = (typeof ReferenceDocumentOwner)[keyof typeof ReferenceDocumentOwner];

/** Used while the setting is empty. */
export const REFERENCE_DOCUMENT_DEFAULT_MAX_BYTES = 15 * 1024 * 1024;

export const REFERENCE_DOCUMENT_MAX_PER_OWNER = 10;

/** All references of a customer together. */
export const REFERENCE_DOCUMENT_MAX_PER_CUSTOMER = 200;

export const REFERENCE_DOCUMENT_CAPTION_MAX_LENGTH = 255;

/** Found out from the content, never from what the browser says. */
export const REFERENCE_DOCUMENT_CONTENT_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/xml',
]);
