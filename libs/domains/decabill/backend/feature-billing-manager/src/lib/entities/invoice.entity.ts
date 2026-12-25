import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';

import { AutoPaymentStatus } from '../constants/auto-payment-status.constants';
import { CustomerType } from '../constants/customer-type.constants';
import type { DocumentDeliveryChannel } from '../constants/document-delivery.constants';
import { DeliveryTermsCode } from '../constants/document-terms.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import { EinvoiceTaxCategoryCode, TaxMode } from '../constants/tax-mode.constants';
import type { DunningStatus } from '../dunning/constants/dunning.constants';
import { ProjectEntity } from '../projects/entities/project.entity';

import { InvoiceLineItemEntity } from './invoice-line-item.entity';
import { SubscriptionEntity } from './subscription.entity';

@Entity('billing_invoices')
export class InvoiceEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'subscription_id', nullable: true })
  subscriptionId?: string;

  @ManyToOne(() => SubscriptionEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionEntity;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'project_id', nullable: true })
  projectId?: string;

  @Column({ type: 'uuid', name: 'offer_id', nullable: true })
  offerId?: string;

  @ManyToOne(() => ProjectEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'project_id' })
  project?: ProjectEntity;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'invoice_number' })
  invoiceNumber?: string;

  @Column({ type: 'enum', enum: InvoiceStatus, enumName: 'invoice_status_enum', default: InvoiceStatus.DRAFT })
  status!: InvoiceStatus;

  @Column({ type: 'varchar', length: 10, default: 'EUR', name: 'currency' })
  currency!: string;

  @Column({ type: 'decimal', precision: 12, scale: 4, default: 0, name: 'subtotal_net' })
  subtotalNet!: number;

  @Column({ type: 'decimal', precision: 12, scale: 4, default: 0, name: 'tax_total' })
  taxTotal!: number;

  @Column({ type: 'decimal', precision: 12, scale: 4, default: 0, name: 'total_gross' })
  totalGross!: number;

  @Column({ type: 'decimal', precision: 12, scale: 4, default: 0, name: 'balance_due' })
  balanceDue!: number;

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

  /** Time the subscription charges of the invoice cover (printed as invoicing period); null without period charges. */
  @Column({ type: 'timestamp', nullable: true, name: 'service_period_start' })
  servicePeriodStart?: Date | null;

  @Column({ type: 'timestamp', nullable: true, name: 'service_period_end' })
  servicePeriodEnd?: Date | null;

  @Column({ type: 'timestamp', nullable: true, name: 'issued_at' })
  issuedAt?: Date;

  @Column({ type: 'date', nullable: true, name: 'due_date' })
  dueDate?: Date;

  @Column({ type: 'timestamp', nullable: true, name: 'voided_at' })
  voidedAt?: Date;

  /** When the invoice was sent to the customer; null while it was issued without notification. */
  @Column({ type: 'timestamp', nullable: true, name: 'sent_at' })
  sentAt?: Date | null;

  /** How the invoice was sent (`email`, `letter`, `manual`); null while unsent. */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'sent_via' })
  sentVia?: DocumentDeliveryChannel | null;

  /** When the credit note of a voided invoice was sent to the customer; null while it was not sent. */
  @Column({ type: 'timestamp', nullable: true, name: 'void_document_sent_at' })
  voidDocumentSentAt?: Date | null;

  /** How the credit note was sent (`email`, `letter`, `manual`); null while unsent. */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'void_document_sent_via' })
  voidDocumentSentVia?: DocumentDeliveryChannel | null;

  @Column({ type: 'timestamp', nullable: true, name: 'paid_at' })
  paidAt?: Date | null;

  /** Payment terms: payable within N days (resolved and frozen at issuance). */
  /** Highest dunning notice level issued (0 = none); mirrors the invoice's dunning case. */
  @Column({ type: 'int', name: 'dunning_level', default: 0 })
  dunningLevel!: number;

  /** Dunning case status (`active`, `paused`, `in_collection`, `closed`) or null without a case. */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'dunning_status' })
  dunningStatus?: DunningStatus | null;

  /** Open (or last) collection case of the invoice. */
  @Column({ type: 'uuid', nullable: true, name: 'collection_case_id' })
  collectionCaseId?: string | null;

  /**
   * Draft held for an accepted offer (`offerId` set, invoicing mode `delayed`): issued automatically at this time.
   * Null on a held draft waits for an admin (`manual`). Unused once issued.
   */
  @Column({ type: 'timestamp', nullable: true, name: 'scheduled_issue_at' })
  scheduledIssueAt?: Date | null;

  @Column({ type: 'int', nullable: true, name: 'payment_due_days' })
  paymentDueDays?: number | null;

  /** Incoterms® 2020 rule or CUSTOM (resolved and frozen at issuance). */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'delivery_terms_code' })
  deliveryTermsCode?: DeliveryTermsCode | null;

  /** Named place for an Incoterms rule. */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'delivery_terms_place' })
  deliveryTermsPlace?: string | null;

  /** Free-text delivery terms when deliveryTermsCode is CUSTOM. */
  @Column({ type: 'text', nullable: true, name: 'delivery_terms_text' })
  deliveryTermsText?: string | null;

  /** Optional free-text note printed on the invoice and embedded as invoice note (BT-22); frozen at issuance. */
  @Column({ type: 'text', nullable: true, name: 'note' })
  note?: string | null;

  /** ISO 11649 structured creditor reference (`RF…`) printed on the invoice for deterministic bank matching. */
  @Column({ type: 'varchar', length: 25, nullable: true, name: 'payment_reference' })
  paymentReference?: string | null;

  /** E-invoice format used for this document (snapshot of customer override / issuer default). */
  @Column({ type: 'varchar', length: 32, nullable: true, name: 'einvoice_format' })
  einvoiceFormat?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'pdf_storage_key' })
  pdfStorageKey?: string;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'effort_report_storage_key' })
  effortReportStorageKey?: string;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'payment_processor' })
  paymentProcessor?: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'external_payment_id' })
  externalPaymentId?: string;

  @Column({
    type: 'varchar',
    length: 32,
    name: 'auto_payment_status',
    default: AutoPaymentStatus.IDLE,
  })
  autoPaymentStatus!: AutoPaymentStatus;

  @Column({ type: 'int', name: 'auto_payment_attempt_count', default: 0 })
  autoPaymentAttemptCount!: number;

  @Column({ type: 'timestamp', nullable: true, name: 'auto_payment_next_retry_at' })
  autoPaymentNextRetryAt?: Date | null;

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

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @OneToMany(() => InvoiceLineItemEntity, (line) => line.invoice)
  lineItems?: InvoiceLineItemEntity[];

  /**
   * Output language the document was produced in (`en`, `de`), frozen at issue: regenerated PDFs, derived documents
   * and copies reuse it. Null only on rows created before multi-language outputs (treated as `en`).
   */
  @Column({ type: 'varchar', length: 8, nullable: true, name: 'language' })
  language?: string | null;
}

/** @deprecated Use InvoiceEntity */
export { InvoiceEntity as InvoiceRefEntity };
