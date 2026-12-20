import type { OutputLanguage } from '@forepath/shared/backend';

import type { BillingDocumentBranding } from './billing-document-branding-config.service';

export interface InvoicePdfAddressView {
  name: string;
  lines: string[];
  vatId?: string;
  email?: string;
}

export interface InvoicePdfLineItemView {
  position: number;
  description: string;
  /** Numbers formatted in the document language (`1,234.50` / `1.234,50`), printed with the currency code. */
  quantity: string;
  unitPriceNet: string;
  taxRate: string;
  lineNet: string;
  lineTax: string;
  lineGross: string;
}

export interface InvoicePdfPaymentDetailsView {
  bank?: string;
  iban?: string;
  bic?: string;
  /** ISO 11649 creditor reference to quote with the transfer (grouped for reading). */
  paymentReference?: string;
}

export interface InvoicePdfViewModel {
  /** Output language of the document: read by the template's `{{t}}` labels (also `<html lang>`). */
  lang: OutputLanguage;
  documentTitle: string;
  documentNumberLabel: string;
  invoiceNumber: string;
  issueDateLabel: string;
  issueDate: string;
  dueDate?: string;
  referencedInvoiceNumber?: string;
  /** The customer's references ("your reference", order date, contract, project, buyer reference). */
  referenceCards?: Array<{ label: string; value: string }>;
  showDueDate: boolean;
  showBalanceDue: boolean;
  statusLabel: string;
  currency: string;
  issuer: InvoicePdfAddressView;
  buyer: InvoicePdfAddressView;
  lineItems: InvoicePdfLineItemView[];
  subtotalNet: string;
  taxTotal: string;
  totalGross: string;
  balanceDue: string;
  taxNote?: string;
  taxModeLabel?: string;
  paymentDetails?: InvoicePdfPaymentDetailsView;
  /** "Service date" (single day) or "Service period". */
  servicePeriodLabel?: string;
  servicePeriod?: string;
  /** Printed payment terms, e.g. "Payable within 14 days of the invoice date without deduction." */
  paymentTerms?: string;
  /** Printed delivery terms (Incoterms® 2020 rule or custom text). */
  deliveryTerms?: string;
  showDocumentTerms?: boolean;
  /** Free-text document note (also embedded as BT-22 invoice note). */
  note?: string;
  /** EPC069-12 SEPA credit transfer QR (SVG data URI); only for open EUR invoices with a valid IBAN. */
  epcQrDataUri?: string;
  /** Identity short SHA stamped when file signing is enabled. */
  authenticityShortSha?: string;
  /** Logo and accent color (`BILLING_DOCUMENT_*`). */
  branding: BillingDocumentBranding;
}
