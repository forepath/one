import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { CustomerType } from '../../constants/customer-type.constants';
import type { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { DeliveryTermsCode } from '../../constants/document-terms.constants';
import { EinvoiceTaxCategoryCode, TaxMode } from '../../constants/tax-mode.constants';
import type { OfferInvoicingMode } from '../constants/offer-invoicing.constants';
import { OfferStatus } from '../constants/offer-status.constants';

import { OfferLineItemEntity } from './offer-line-item.entity';

@Entity('billing_offers')
export class OfferEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'offer_number' })
  offerNumber?: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'number_scope' })
  numberScope?: string | null;

  @Column({
    type: 'enum',
    enum: OfferStatus,
    enumName: 'offer_status_enum',
    default: OfferStatus.DRAFT,
    name: 'status',
  })
  status!: OfferStatus;

  @Column({ type: 'varchar', length: 10, default: 'EUR', name: 'currency' })
  currency!: string;

  @Column({ type: 'decimal', precision: 12, scale: 4, default: 0, name: 'subtotal_net' })
  subtotalNet!: number;

  @Column({ type: 'decimal', precision: 12, scale: 4, default: 0, name: 'tax_total' })
  taxTotal!: number;

  @Column({ type: 'decimal', precision: 12, scale: 4, default: 0, name: 'total_gross' })
  totalGross!: number;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'tax_mode' })
  taxMode?: TaxMode | null;

  @Column({ type: 'varchar', length: 2, nullable: true, name: 'tax_country_code' })
  taxCountryCode?: string | null;

  @Column({ type: 'text', nullable: true, name: 'tax_note' })
  taxNote?: string | null;

  @Column({ type: 'varchar', length: 8, nullable: true, name: 'einvoice_tax_category_code' })
  einvoiceTaxCategoryCode?: EinvoiceTaxCategoryCode | string | null;

  @Column({ type: 'decimal', precision: 8, scale: 4, nullable: true, name: 'resolved_tax_rate' })
  resolvedTaxRate?: number | null;

  @Column({ type: 'varchar', length: 32, nullable: true, name: 'buyer_vat_id' })
  buyerVatId?: string | null;

  @Column({ type: 'varchar', length: 2, nullable: true, name: 'buyer_country' })
  buyerCountry?: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'buyer_customer_type' })
  buyerCustomerType?: CustomerType | null;

  @Column({ type: 'varchar', length: 2, nullable: true, name: 'issuer_country' })
  issuerCountry?: string | null;

  @Column({ type: 'boolean', nullable: true, name: 'issuer_is_in_eu' })
  issuerIsInEu?: boolean | null;

  @Column({ type: 'timestamp', nullable: true, name: 'expires_at' })
  expiresAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true, name: 'archived_at' })
  archivedAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true, name: 'accepted_at' })
  acceptedAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true, name: 'declined_at' })
  declinedAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true, name: 'expired_at' })
  expiredAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true, name: 'revoked_at' })
  revokedAt?: Date | null;

  /**
   * When the offer was sent to the customer; null for drafts and for offers archived without notification (they
   * are visible in the customer's account either way, like invoices).
   */
  @Column({ type: 'timestamp', nullable: true, name: 'sent_at' })
  sentAt?: Date | null;

  /** How the offer was sent (`email`, `letter`, `manual`); null while unsent. */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'sent_via' })
  sentVia?: DocumentDeliveryChannel | null;

  /** Email the customer when the (sent) offer expires; chosen when archiving. */
  @Column({ type: 'boolean', default: false, name: 'notify_on_expiry' })
  notifyOnExpiry!: boolean;

  @Column({ type: 'boolean', default: false, name: 'bill_to_open_positions' })
  billToOpenPositions!: boolean;

  /** Payment terms: payable within N days (null inherits the global default until archived; frozen on archive). */
  @Column({ type: 'int', nullable: true, name: 'payment_due_days' })
  paymentDueDays?: number | null;

  /** Incoterms® 2020 rule or CUSTOM (null inherits the global default until archived; frozen on archive). */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'delivery_terms_code' })
  deliveryTermsCode?: DeliveryTermsCode | null;

  /** Named place for an Incoterms rule. */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'delivery_terms_place' })
  deliveryTermsPlace?: string | null;

  /** Free-text delivery terms when deliveryTermsCode is CUSTOM. */
  @Column({ type: 'text', nullable: true, name: 'delivery_terms_text' })
  deliveryTermsText?: string | null;

  /** Optional free-text note printed on the offer and embedded as document note (BT-22); frozen on archive. */
  @Column({ type: 'text', nullable: true, name: 'note' })
  note?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'pdf_storage_key' })
  pdfStorageKey?: string | null;

  /**
   * When the standard / article lines are invoiced after acceptance (`immediate`, `delayed`, `manual`). Null on drafts
   * inherits `BILLING_OFFER_INVOICING_MODE`; frozen on archive.
   */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'invoicing_mode' })
  invoicingMode?: OfferInvoicingMode | null;

  /** Days between fulfillment and the automatic invoice (`delayed`); null inherits the default; frozen on archive. */
  @Column({ type: 'int', nullable: true, name: 'invoice_delay_days' })
  invoiceDelayDays?: number | null;

  /** The acceptance was recorded by an admin (given outside the customer account). */
  @Column({ type: 'boolean', default: false, name: 'accepted_by_admin' })
  acceptedByAdmin!: boolean;

  /** Number of the order confirmation generated on acceptance (`{offerNumber}-OC`). */
  @Column({ type: 'varchar', length: 80, nullable: true, name: 'confirmation_number' })
  confirmationNumber?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'confirmation_pdf_storage_key' })
  confirmationPdfStorageKey?: string | null;

  /** When the order confirmation was sent to the customer; null while unsent (e.g. recorded without notification). */
  @Column({ type: 'timestamp', nullable: true, name: 'confirmation_sent_at' })
  confirmationSentAt?: Date | null;

  /** How the order confirmation was sent (`email`, `letter`); null while unsent. */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'confirmation_sent_via' })
  confirmationSentVia?: DocumentDeliveryChannel | null;

  /** Customer's purchase order reference ("your reference", BT-13); see `CustomerReferenceSnapshot`. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_order_reference' })
  customerOrderReference?: string | null;

  /** Date of the customer's order (printed with the order reference). */
  @Column({ type: 'date', nullable: true, name: 'customer_order_date' })
  customerOrderDate?: string | null;

  /** Customer's contract reference (BT-12). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_contract_reference' })
  customerContractReference?: string | null;

  /** Customer's project reference (BT-11). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_project_reference' })
  customerProjectReference?: string | null;

  /** Buyer reference (BT-10) of this document; overrides the customer profile value. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'buyer_reference' })
  buyerReference?: string | null;

  /** The customer must give an order reference (`customerOrderReference`) to accept this offer. */
  @Column({ type: 'boolean', default: false, name: 'customer_reference_required' })
  customerReferenceRequired!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @OneToMany(() => OfferLineItemEntity, (line) => line.offer)
  lineItems?: OfferLineItemEntity[];

  /**
   * Output language the document was produced in (`en`, `de`), frozen at issue: regenerated PDFs, derived documents
   * and copies reuse it. Null only on rows created before multi-language outputs (treated as `en`).
   */
  @Column({ type: 'varchar', length: 8, nullable: true, name: 'language' })
  language?: string | null;
}
