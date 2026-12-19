import { FALLBACK_OUTPUT_LANGUAGE, type OutputLanguage } from '@forepath/shared/backend';

import type { InvoiceEntity } from '../entities/invoice.entity';
import { BILLING_MESSAGES } from '../i18n/billing-messages';

import { buildCreditNoteSettlementTerms } from './e-invoice-document-options';
import { documentLanguageOf } from './invoice-pdf-amount.util';
import type { InvoicingPeriod } from './invoicing-period.util';

export interface InvoicePdfPresentationOptions {
  /** Output language of the document (labels, dates, amounts); default: the invoice's frozen language. */
  language?: OutputLanguage;
  documentTitle: string;
  documentNumber: string;
  documentNumberLabel: string;
  /** Label of the issue date ("Issue date" / "Rechnungsdatum"); default `invoice.pdf.issueDate`. */
  issueDateLabel?: string;
  issueDate: Date;
  showDueDate: boolean;
  showBalanceDue: boolean;
  referencedInvoiceNumber?: string;
  includePaymentDetails: boolean;
  creditGross?: number;
  /** Print the document's payment / delivery terms (invoices only; credit notes reference the original). */
  includeDocumentTerms?: boolean;
  /** Service period (Leistungszeitraum) printed in the header; same as the e-invoice billing period. */
  servicePeriod?: InvoicingPeriod;
  /** Fixed payment-terms text (partial credit notes), printed instead of the document's own terms. */
  paymentTermsText?: string;
  /** Print the EPC069-12 SEPA payment QR (GiroCode) next to the bank details when applicable. */
  includePaymentQr?: boolean;
  /** Free-text document note (same text as the embedded BT-22 invoice note). */
  note?: string | null;
  /**
   * Print the own logo. `false` for supplier invoice copies: their issuer is the supplier, so the own logo would
   * misattribute the document. The brand color applies to every document. Default `true`.
   */
  ownLogo?: boolean;
}

export interface BuildInvoicePdfPresentationOptions {
  zeroBalancePromotional?: boolean;
  /** Calendar document issue date (YYYY-MM-DD or Date). Preferred over lifecycle issuedAt. */
  documentIssueDate?: Date | string | null;
  /** Service period printed on the document (customer invoices). */
  servicePeriod?: InvoicingPeriod;
  /** Opt-in SEPA payment QR (customer invoices only; supplier copies never get one). */
  includePaymentQr?: boolean;
  /** Output language; default the invoice's frozen language (supplier copies: the tenant default language). */
  language?: OutputLanguage;
}

/**
 * Resolves the date printed on invoice PDFs as "Issue date".
 * Prefer an explicit calendar issue date (supplier expenses) over lifecycle issuedAt.
 */
export function resolveInvoicePdfIssueDate(invoice: InvoiceEntity, documentIssueDate?: Date | string | null): Date {
  if (documentIssueDate instanceof Date && !Number.isNaN(documentIssueDate.getTime())) {
    return documentIssueDate;
  }

  if (typeof documentIssueDate === 'string' && documentIssueDate.trim()) {
    return parseCalendarDate(documentIssueDate);
  }

  const calendarIssueDate = (invoice as InvoiceEntity & { issueDate?: string | Date | null }).issueDate;

  if (calendarIssueDate instanceof Date && !Number.isNaN(calendarIssueDate.getTime())) {
    return calendarIssueDate;
  }

  if (typeof calendarIssueDate === 'string' && calendarIssueDate.trim()) {
    return parseCalendarDate(calendarIssueDate);
  }

  return invoice.issuedAt ?? invoice.createdAt;
}

function parseCalendarDate(value: string): Date {
  const dateOnly = value.trim().slice(0, 10);

  return new Date(`${dateOnly}T12:00:00.000Z`);
}

export function buildInvoicePdfPresentation(
  invoice: InvoiceEntity,
  options?: BuildInvoicePdfPresentationOptions,
): InvoicePdfPresentationOptions {
  const issueDate = resolveInvoicePdfIssueDate(invoice, options?.documentIssueDate);
  const language = options?.language ?? documentLanguageOf(invoice);
  const t = BILLING_MESSAGES.forLanguage(language);
  const header = {
    language,
    documentTitle: t('invoice.pdf.title.invoice'),
    documentNumber: invoice.invoiceNumber ?? invoice.id,
    documentNumberLabel: t('invoice.pdf.numberLabel.invoice'),
    issueDateLabel: t('invoice.pdf.issueDate'),
    issueDate,
  };

  if (options?.zeroBalancePromotional) {
    return {
      ...header,
      showDueDate: false,
      showBalanceDue: false,
      includePaymentDetails: false,
      includeDocumentTerms: true,
      note: invoice.note ?? null,
      ...(options.servicePeriod ? { servicePeriod: options.servicePeriod } : {}),
    };
  }

  return {
    ...header,
    showDueDate: true,
    showBalanceDue: true,
    includePaymentDetails: true,
    includeDocumentTerms: true,
    includePaymentQr: options?.includePaymentQr === true,
    note: invoice.note ?? null,
    ...(options?.servicePeriod ? { servicePeriod: options.servicePeriod } : {}),
  };
}

/** Header of a credit note in its language (the language of the invoice it corrects). */
function creditNoteHeader(language: OutputLanguage, creditNoteNumber: string, issueDate: Date) {
  const t = BILLING_MESSAGES.forLanguage(language);

  return {
    language,
    documentTitle: t('invoice.pdf.title.creditNote'),
    documentNumber: creditNoteNumber,
    documentNumberLabel: t('invoice.pdf.numberLabel.creditNote'),
    issueDateLabel: t('invoice.pdf.creditNoteDate'),
    issueDate,
  };
}

export function buildCreditNotePdfPresentation(
  creditNoteNumber: string,
  voidedAt: Date,
  originalInvoiceNumber: string,
  servicePeriod?: InvoicingPeriod,
  note?: string | null,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
): InvoicePdfPresentationOptions {
  return {
    ...creditNoteHeader(language, creditNoteNumber, voidedAt),
    showDueDate: false,
    showBalanceDue: false,
    referencedInvoiceNumber: originalInvoiceNumber,
    includePaymentDetails: false,
    note: note ?? null,
    ...(servicePeriod ? { servicePeriod } : {}),
  };
}

export function buildPartialCreditNotePdfPresentation(
  creditNoteNumber: string,
  issuedAt: Date,
  originalInvoiceNumber: string,
  creditGross: number,
  servicePeriod?: InvoicingPeriod,
  language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
): InvoicePdfPresentationOptions {
  return {
    ...creditNoteHeader(language, creditNoteNumber, issuedAt),
    showDueDate: false,
    showBalanceDue: true,
    referencedInvoiceNumber: originalInvoiceNumber,
    includePaymentDetails: false,
    creditGross,
    paymentTermsText: buildCreditNoteSettlementTerms(originalInvoiceNumber, language),
    ...(servicePeriod ? { servicePeriod } : {}),
  };
}
