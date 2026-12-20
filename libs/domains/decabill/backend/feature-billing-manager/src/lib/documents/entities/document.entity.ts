import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { DocumentSource, DocumentStatus } from '../constants/document.constants';
import type { DocumentDefinition } from '../utils/document-definition.types';

/**
 * Signable document (`DOC-2026-00001`), always in exactly one language. Drafts hold an editable definition; sending
 * freezes it (building block versions resolved, variables filled), renders and archives the content PDF everyone
 * signs. Completion archives the final PDF (signatures, protocol pages, embedded signer signatures, platform seal).
 */
@Entity('billing_documents')
@Index('idx_billing_documents_tenant_status', ['tenantId', 'status'])
@Index('uq_billing_documents_number', ['tenantId', 'number'], { unique: true })
export class DocumentEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 32, name: 'number' })
  number!: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'number_scope' })
  numberScope?: string | null;

  @Column({ type: 'varchar', length: 200, name: 'title' })
  title!: string;

  /** The document's only language (`en`, `de`). */
  @Column({ type: 'varchar', length: 8, name: 'language' })
  language!: string;

  @Column({ type: 'varchar', length: 16, default: DocumentStatus.DRAFT, name: 'status' })
  status!: DocumentStatus;

  @Column({ type: 'varchar', length: 16, default: DocumentSource.EDITOR, name: 'source' })
  source!: DocumentSource;

  @Column({ type: 'uuid', nullable: true, name: 'template_id' })
  templateId?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'template_version_id' })
  templateVersionId?: string | null;

  @Column({ type: 'jsonb', name: 'definition' })
  definition!: DocumentDefinition;

  /** Snapshot at send: building block versions resolved, variables substituted. */
  @Column({ type: 'jsonb', nullable: true, name: 'frozen_definition' })
  frozenDefinition?: DocumentDefinition | null;

  /** Message to the signers (invitation email). */
  @Column({ type: 'varchar', length: 2000, nullable: true, name: 'message' })
  message?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'content_storage_key' })
  contentStorageKey?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'content_stored_file_id' })
  contentStoredFileId?: string | null;

  /** SHA-256 of the content PDF every signer signs. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'content_sha256' })
  contentSha256?: string | null;

  @Column({ type: 'int', nullable: true, name: 'content_page_count' })
  contentPageCount?: number | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'final_storage_key' })
  finalStorageKey?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'final_stored_file_id' })
  finalStoredFileId?: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'final_sha256' })
  finalSha256?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'expires_at' })
  expiresAt?: Date | null;

  /** Days after the invitation of the first reminder; null = no reminders. */
  @Column({ type: 'int', nullable: true, name: 'reminder_first_days' })
  reminderFirstDays?: number | null;

  @Column({ type: 'int', nullable: true, name: 'reminder_interval_days' })
  reminderIntervalDays?: number | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'next_reminder_at' })
  nextReminderAt?: Date | null;

  /** Signers may sign on paper (print, sign, upload the scan). */
  @Column({ type: 'boolean', default: false, name: 'allow_paper' })
  allowPaper!: boolean;

  /** Customers see the document even when they are not a party (linked customer). */
  @Column({ type: 'boolean', default: false, name: 'shared_with_customer' })
  sharedWithCustomer!: boolean;

  /** Customer the document belongs to (from links / parties): visibility and notification routing. */
  @Column({ type: 'uuid', nullable: true, name: 'customer_user_id' })
  customerUserId?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'sent_at' })
  sentAt?: Date | null;

  /** Delivery claim of the explicit Send action (spooler `document.send`). */
  @Column({ type: 'timestamptz', nullable: true, name: 'delivered_at' })
  deliveredAt?: Date | null;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'delivered_via' })
  deliveredVia?: DocumentDeliveryChannel | null;

  /** Claim of the run producing the final PDF (null = unclaimed); stale claims are taken over by the retry job. */
  @Column({ type: 'timestamptz', nullable: true, name: 'completion_claimed_at' })
  completionClaimedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'completed_at' })
  completedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'declined_at' })
  declinedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'voided_at' })
  voidedAt?: Date | null;

  @Column({ type: 'varchar', length: 1000, nullable: true, name: 'void_reason' })
  voidReason?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'expired_at' })
  expiredAt?: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
