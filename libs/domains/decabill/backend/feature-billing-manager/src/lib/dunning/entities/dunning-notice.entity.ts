import { decimalTransformer } from '@forepath/shared/backend/util-database';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

import type { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import type { DunningInterestRule } from '../constants/dunning.constants';
import type { InterestSegment } from '../utils/dunning-interest.util';

export interface DunningInterestDetails {
  rule: DunningInterestRule;
  defaultSince: string | null;
  segments: InterestSegment[];
}

/** Issued dunning notice (numbered PDF document; delivered like invoices). */
@Entity('billing_dunning_notices')
export class DunningNoticeEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'case_id' })
  caseId!: string;

  @Column({ type: 'uuid', name: 'invoice_id' })
  invoiceId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'int', name: 'level' })
  level!: number;

  @Column({ type: 'varchar', length: 100, name: 'level_name' })
  levelName!: string;

  @Column({ type: 'varchar', length: 64, name: 'number' })
  number!: string;

  @Column({ type: 'varchar', length: 64, name: 'number_scope' })
  numberScope!: string;

  @Column({ type: 'date', name: 'notice_date' })
  noticeDate!: string;

  @Column({ type: 'date', name: 'deadline' })
  deadline!: string;

  @Column({ type: 'varchar', length: 10, name: 'currency' })
  currency!: string;

  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'principal_due', transformer: decimalTransformer })
  principalDue!: number;

  /** Default interest accrued until the notice date (cumulative). */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'interest_amount',
    default: 0,
    transformer: decimalTransformer,
  })
  interestAmount!: number;

  /** Cost reimbursement charged with this notice. */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'fees_amount',
    default: 0,
    transformer: decimalTransformer,
  })
  feesAmount!: number;

  /** Flat fee charged with this notice (only once per invoice). */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'flat_fee_amount',
    default: 0,
    transformer: decimalTransformer,
  })
  flatFeeAmount!: number;

  /** All open charges as of the notice (interest + fees − collected − waived). */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'charges_open',
    default: 0,
    transformer: decimalTransformer,
  })
  chargesOpen!: number;

  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'total_due', transformer: decimalTransformer })
  totalDue!: number;

  /** Interest rule and periods as printed on the notice (frozen with the document). */
  @Column({ type: 'jsonb', nullable: true, name: 'interest_details' })
  interestDetails!: DunningInterestDetails | null;

  /** Level texts as printed (frozen with the document). */
  @Column({ type: 'text', nullable: true, name: 'intro_text' })
  introText!: string | null;

  @Column({ type: 'text', nullable: true, name: 'closing_text' })
  closingText!: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'pdf_storage_key' })
  pdfStorageKey!: string | null;

  @Column({ type: 'timestamp', nullable: true, name: 'sent_at' })
  sentAt!: Date | null;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'sent_via' })
  sentVia!: DocumentDeliveryChannel | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  /**
   * Output language the document was produced in (`en`, `de`), frozen at issue: regenerated PDFs, derived documents
   * and copies reuse it. Null only on rows created before multi-language outputs (treated as `en`).
   */
  @Column({ type: 'varchar', length: 8, nullable: true, name: 'language' })
  language?: string | null;
}
