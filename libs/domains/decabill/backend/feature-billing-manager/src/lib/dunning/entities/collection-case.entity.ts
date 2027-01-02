import type { CollectionCaseOutcome } from '@forepath/decabill/backend/util-contributor-host';
import { decimalTransformer } from '@forepath/shared/backend/util-database';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { CollectionCaseStatus } from '../constants/collection.constants';

/** Invoice handed over to a collection provider. */
@Entity('billing_collection_cases')
export class CollectionCaseEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'invoice_id' })
  invoiceId!: string;

  @Column({ type: 'uuid', nullable: true, name: 'dunning_case_id' })
  dunningCaseId!: string | null;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 64, name: 'number' })
  number!: string;

  @Column({ type: 'varchar', length: 64, name: 'number_scope' })
  numberScope!: string;

  @Column({ type: 'varchar', length: 64, name: 'provider' })
  provider!: string;

  /** The provider's case id (manual provider: none). */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'external_id' })
  externalId!: string | null;

  @Column({ type: 'varchar', length: 16, name: 'status' })
  status!: CollectionCaseStatus;

  @Column({ type: 'varchar', length: 24, nullable: true, name: 'outcome' })
  outcome!: CollectionCaseOutcome | null;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'status_reason' })
  statusReason!: string | null;

  @Column({ type: 'varchar', length: 10, name: 'currency' })
  currency!: string;

  /** Open principal at handover. */
  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'principal_amount', transformer: decimalTransformer })
  principalAmount!: number;

  /** Open dunning charges at handover. */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'charges_amount',
    default: 0,
    transformer: decimalTransformer,
  })
  chargesAmount!: number;

  /** Collected from the debtor (gross, applied to the invoice). */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'recovered_amount',
    default: 0,
    transformer: decimalTransformer,
  })
  recoveredAmount!: number;

  /** Commission retained by the agency (booked as collection costs). */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'commission_amount',
    default: 0,
    transformer: decimalTransformer,
  })
  commissionAmount!: number;

  /** Case file PDF (summary + invoice + notices) in file storage (`customer/collections`). */
  @Column({ type: 'varchar', length: 512, nullable: true, name: 'case_file_storage_key' })
  caseFileStorageKey!: string | null;

  /** Machine-readable case data (JSON) in file storage. */
  @Column({ type: 'varchar', length: 512, nullable: true, name: 'case_data_storage_key' })
  caseDataStorageKey!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'agency_name' })
  agencyName!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'agency_email' })
  agencyEmail!: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'sent_to_agency_at' })
  sentToAgencyAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'handed_over_at' })
  handedOverAt!: Date;

  @Column({ type: 'uuid', nullable: true, name: 'handed_over_by_user_id' })
  handedOverByUserId!: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'closed_at' })
  closedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  /**
   * Output language the document was produced in (`en`, `de`), frozen at issue: regenerated PDFs, derived documents
   * and copies reuse it. Null only on rows created before multi-language outputs (treated as `en`).
   */
  @Column({ type: 'varchar', length: 8, nullable: true, name: 'language' })
  language?: string | null;
}
