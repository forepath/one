import { DeliveryTermsCode } from '../constants/document-terms.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import { TaxCategory } from '../constants/tax-category.constants';

import type { CustomerReferencesResponseDto } from './customer-reference.dto';

export class InvoiceLineItemResponseDto {
  description!: string;
  quantity!: number;
  unitPriceNet!: number;
  taxCategory!: TaxCategory;
  taxRate!: number;
  lineNet!: number;
  lineTax!: number;
  lineGross!: number;
  /** Set on article positions (inventory withdrawal on issue). */
  inventoryArticleId?: string | null;
}

export class InvoiceTaxBreakdownDto {
  taxCategory!: TaxCategory;
  taxRate!: number;
  taxAmount!: number;
}

export class InvoiceDetailResponseDto {
  id!: string;
  subscriptionId?: string;
  invoiceNumber?: string;
  status!: InvoiceStatus;
  currency!: string;
  subtotalNet!: number;
  taxTotal!: number;
  totalGross!: number;
  balanceDue!: number;
  taxMode?: string;
  taxCountryCode?: string;
  taxNote?: string;
  einvoiceTaxCategoryCode?: string;
  resolvedTaxRate?: number;
  buyerVatId?: string;
  /** ISO 11649 structured creditor reference (`RF…`) assigned at issuance. */
  paymentReference?: string;
  /** E-invoice format snapshotted at issuance (customer override or issuer default). */
  einvoiceFormat?: string;
  lineItems!: InvoiceLineItemResponseDto[];
  taxBreakdown!: InvoiceTaxBreakdownDto[];
  issuedAt?: Date;
  dueDate?: Date;
  /** Payment terms frozen at issuance (null for drafts and documents issued before terms existed). */
  paymentDueDays!: number | null;
  /** Delivery terms frozen at issuance (Incoterms® 2020 rule or CUSTOM). */
  deliveryTermsCode!: DeliveryTermsCode | null;
  deliveryTermsPlace!: string | null;
  deliveryTermsText!: string | null;
  /** Free-text document note (printed on the PDF and embedded as BT-22); null when none. */
  note!: string | null;
  /** The customer's references ("your reference", BT-13 / BT-12 / BT-11 / BT-10); null when none. */
  customerReferences!: CustomerReferencesResponseDto | null;
  paidAt?: Date | null;
  createdAt!: Date;
  canPay!: boolean;
  canDownload!: boolean;
  canPreview!: boolean;
  canDownloadVoidDocument?: boolean;
  canDownloadEffortReport?: boolean;
  voidDocumentNumber?: string;
  autoPaymentStatus?: string;
  /** Open balance above zero but below `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` (EUR; other currencies at today's rate). */
  belowMinimumPayment?: boolean;
}
