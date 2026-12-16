import type { AutoPaymentStatus } from '../constants/auto-payment-status.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';

import type { CustomerReferencesResponseDto } from './customer-reference.dto';

export class InvoiceResponseDto {
  id!: string;
  subscriptionId?: string;
  invoiceNumber?: string;
  status?: InvoiceStatus | string;
  balance?: number;
  totalGross?: number;
  /** ISO 4217 code of `balance` and `totalGross`. */
  currency?: string;
  subscriptionNumber?: string;
  createdAt!: Date;
  /** When the invoice was issued (null for drafts); lists show it as "Issued" instead of the record date. */
  issuedAt?: Date | null;
  dueDate?: Date;
  paidAt?: Date | null;
  canPay!: boolean;
  canDownload!: boolean;
  canPreview!: boolean;
  canDownloadVoidDocument?: boolean;
  canDownloadEffortReport?: boolean;
  voidDocumentNumber?: string;
  autoPaymentStatus?: AutoPaymentStatus | string;
  /** Open balance above zero but below `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` (EUR; other currencies at today's rate). */
  belowMinimumPayment?: boolean;
  /** Highest dunning notice level issued (0 = none). */
  dunningLevel?: number;
  /** `active`, `paused`, `in_collection`, `closed` or null (no dunning). */
  dunningStatus?: string | null;
  /** The customer's references ("your reference", BT-13 / BT-12 / BT-11 / BT-10); null when none. */
  customerReferences?: CustomerReferencesResponseDto | null;
}

export class InitiatePaymentResponseDto {
  checkoutUrl!: string;
}
