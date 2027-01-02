import { REFERENCE_DOCUMENT_DEFAULT_MAX_BYTES } from '@decabill/documents-api';

/** For the upload of documents to supplier invoices. The area `documents` reads the same setting. */
export function referenceDocumentMaxBytes(): number {
  const configured = Number(process.env.BILLING_REFERENCE_DOCUMENT_MAX_BYTES);

  return Number.isFinite(configured) && configured > 0 ? configured : REFERENCE_DOCUMENT_DEFAULT_MAX_BYTES;
}
