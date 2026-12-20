import { FALLBACK_OUTPUT_LANGUAGE, type OutputLanguage } from '@forepath/shared/backend';

import { BILLING_MESSAGES } from '../i18n/billing-messages';

/**
 * UNTDID 1001 codes from the EN 16931 BT-3 code list (BR-CL-01): 380 commercial invoice, 381 credit note,
 * 325 proforma invoice (offers / quotations, which have no code of their own).
 */
export type EInvoiceDocumentTypeCode = '380' | '325' | '381';

export interface EInvoiceDocumentOptions {
  typeCode: EInvoiceDocumentTypeCode;
  documentId: string;
  issueDate: Date;
  duePayableAmount: number;
  includePaymentMeans: boolean;
  referencedInvoiceNumber?: string;
  /** Embed the document's payment terms (BT-20) and delivery terms (note, subject code AAR). */
  includeDocumentTerms?: boolean;
  /** Embed the payment due date (BT-9) from the document's due date. */
  includeDueDate?: boolean;
  /** Fixed BT-20 text (credit notes with an amount due, where the document carries no payment terms of its own). */
  paymentTermsDescription?: string;
  /** Free-text document note, embedded as invoice note (BG-1 / BT-22) without a subject code (BT-21 is optional). */
  note?: string | null;
  /**
   * VAT accounting currency (BT-6) and the invoice total VAT amount in it (BT-111); only set when it differs from the
   * invoice currency (BT-5). Without it no BT-6/BT-111 is written (documents in the VAT currency stay unchanged).
   */
  taxCurrency?: EInvoiceTaxCurrency;
  /** Customer's contract reference (BT-12). */
  contractReference?: string | null;
  /** Customer's project reference (BT-11). */
  projectReference?: string | null;
  /** Supporting documents (BG-24) referenced by id and description (never embedded). */
  supportingDocuments?: EInvoiceSupportingDocument[];
}

export interface EInvoiceSupportingDocument {
  /** BT-122 supporting document reference. */
  id: string;
  /** BT-123 supporting document description. */
  description?: string | null;
}

/** Adds the customer's contract / project references of a document (BT-12 / BT-11) to its e-invoice options. */
export function withCustomerReferenceDocumentOptions<T extends EInvoiceDocumentOptions>(
  options: T,
  references:
    | { customerContractReference?: string | null; customerProjectReference?: string | null }
    | null
    | undefined,
  supportingDocuments?: EInvoiceSupportingDocument[],
): T {
  const contractReference = references?.customerContractReference?.trim() || null;
  const projectReference = references?.customerProjectReference?.trim() || null;

  if (!contractReference && !projectReference && !supportingDocuments?.length) {
    return options;
  }

  return {
    ...options,
    contractReference,
    projectReference,
    ...(supportingDocuments?.length ? { supportingDocuments } : {}),
  };
}

export interface EInvoiceTaxCurrency {
  /** ISO 4217 VAT accounting currency (BT-6). */
  code: string;
  /** Invoice total VAT amount in `code` (BT-111), converted at the invoice date rate. */
  taxTotal: number;
}

export const DEFAULT_INVOICE_DOCUMENT_OPTIONS: Omit<EInvoiceDocumentOptions, 'documentId' | 'issueDate'> = {
  typeCode: '380',
  duePayableAmount: 0,
  includePaymentMeans: true,
};

export function buildCreditNoteDocumentOptions(
  creditNoteNumber: string,
  voidedAt: Date,
  originalInvoiceNumber: string,
  note?: string | null,
): EInvoiceDocumentOptions {
  return {
    typeCode: '381',
    documentId: creditNoteNumber,
    issueDate: voidedAt,
    duePayableAmount: 0,
    includePaymentMeans: false,
    referencedInvoiceNumber: originalInvoiceNumber,
    note: note ?? null,
  };
}

/** How a partial credit is settled (withdrawal refunds and configuration-change credits), in the document language. */
export function buildCreditNoteSettlementTerms(
  originalInvoiceNumber: string,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
): string {
  return BILLING_MESSAGES.translate(language, 'terms.payment.creditNoteSettlement', {
    invoiceNumber: originalInvoiceNumber,
  });
}

export function buildCreditNoteNumber(invoiceNumber: string): string {
  return `${invoiceNumber}-CN`;
}

export function buildPartialCreditNoteNumber(invoiceNumber: string, suffix: string): string {
  return `${invoiceNumber}-CN-${suffix}`;
}

export function buildPartialCreditNoteDocumentOptions(
  creditNoteNumber: string,
  issuedAt: Date,
  originalInvoiceNumber: string,
  creditGross: number,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
): EInvoiceDocumentOptions {
  return {
    typeCode: '381',
    documentId: creditNoteNumber,
    issueDate: issuedAt,
    duePayableAmount: creditGross,
    includePaymentMeans: false,
    referencedInvoiceNumber: originalInvoiceNumber,
    // BR-CO-25: a positive amount due needs a due date (BT-9) or payment terms (BT-20).
    paymentTermsDescription: buildCreditNoteSettlementTerms(originalInvoiceNumber, language),
  };
}

export function buildInvoiceDocumentOptions(invoice: {
  invoiceNumber?: string;
  id: string;
  issuedAt?: Date;
  createdAt: Date;
  balanceDue: number;
  note?: string | null;
}): EInvoiceDocumentOptions {
  return {
    typeCode: '380',
    documentId: invoice.invoiceNumber ?? invoice.id,
    issueDate: invoice.issuedAt ?? invoice.createdAt,
    duePayableAmount: Number(invoice.balanceDue),
    includePaymentMeans: true,
    includeDocumentTerms: true,
    includeDueDate: true,
    note: invoice.note ?? null,
  };
}

export function buildZeroBalancePromotionalInvoiceDocumentOptions(invoice: {
  invoiceNumber?: string;
  id: string;
  issuedAt?: Date;
  createdAt: Date;
  note?: string | null;
}): EInvoiceDocumentOptions {
  return {
    // A real (tax) invoice that is paid on issue by the promotion: commercial invoice, nothing due (prepaid).
    typeCode: '380',
    documentId: invoice.invoiceNumber ?? invoice.id,
    issueDate: invoice.issuedAt ?? invoice.createdAt,
    duePayableAmount: 0,
    includePaymentMeans: false,
    includeDocumentTerms: true,
    note: invoice.note ?? null,
  };
}

/**
 * Order confirmation of an accepted offer: like the offer (325, no payment means) under its own number and dated at
 * acceptance.
 */
export function buildOrderConfirmationDocumentOptions(
  offer: Parameters<typeof buildOfferDocumentOptions>[0],
  confirmationNumber: string,
  acceptedAt: Date,
): EInvoiceDocumentOptions {
  return { ...buildOfferDocumentOptions(offer), documentId: confirmationNumber, issueDate: acceptedAt };
}

export function buildOfferDocumentOptions(offer: {
  offerNumber?: string | null;
  id: string;
  archivedAt?: Date | null;
  createdAt: Date;
  totalGross: number;
  note?: string | null;
}): EInvoiceDocumentOptions {
  return {
    typeCode: '325',
    documentId: offer.offerNumber ?? offer.id,
    issueDate: offer.archivedAt ?? offer.createdAt,
    duePayableAmount: Number(offer.totalGross),
    includePaymentMeans: false,
    includeDocumentTerms: true,
    note: offer.note ?? null,
  };
}
