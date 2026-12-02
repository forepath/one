import type { AutoPaymentStatus } from '../constants/auto-payment-status.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';

export class InvoiceResponseDto {
  id!: string;
  subscriptionId?: string;
  invoiceNumber?: string;
  status?: InvoiceStatus | string;
  balance?: number;
  totalGross?: number;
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
  canDownloadTimeReport?: boolean;
  voidDocumentNumber?: string;
  autoPaymentStatus?: AutoPaymentStatus | string;
  /** Highest dunning notice level issued (0 = none). */
  dunningLevel?: number;
  /** `active`, `paused`, `in_collection`, `closed` or null (no dunning). */
  dunningStatus?: string | null;
}

export class InitiatePaymentResponseDto {
  checkoutUrl!: string;
}
