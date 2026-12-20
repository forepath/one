import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import {
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  type DocumentSignatureMethod,
} from '../constants/document.constants';

/**
 * A party of a document: a signer of one role or a copy recipient. Employees and customers are accounts; external
 * parties sign through a link (token stored as SHA-256 only) and an emailed code (encrypted, attempt-limited).
 */
@Entity('billing_document_parties')
@Index('idx_billing_document_parties_document', ['documentId'])
@Index('idx_billing_document_parties_user', ['tenantId', 'userId', 'status'])
@Index('uq_billing_document_parties_token', ['accessTokenHash'], {
  unique: true,
  where: 'access_token_hash IS NOT NULL',
})
export class DocumentPartyEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'document_id' })
  documentId!: string;

  /** Role key (signers); null for copy recipients. */
  @Column({ type: 'varchar', length: 32, nullable: true, name: 'role_key' })
  roleKey?: string | null;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: DocumentPartyKind;

  @Column({ type: 'varchar', length: 8, default: DocumentPartyAction.SIGN, name: 'action' })
  action!: DocumentPartyAction;

  @Column({ type: 'uuid', nullable: true, name: 'user_id' })
  userId?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'external_signer_id' })
  externalSignerId?: string | null;

  @Column({ type: 'varchar', length: 200, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 255, name: 'email' })
  email!: string;

  @Column({ type: 'varchar', length: 200, nullable: true, name: 'company' })
  company?: string | null;

  /** Postal address lines (contract party block, protocol). */
  @Column({ type: 'jsonb', nullable: true, name: 'address_lines' })
  addressLines?: string[] | null;

  /** Same number = sign in parallel; higher numbers are invited after all lower ones signed. */
  @Column({ type: 'int', default: 1, name: 'signing_order' })
  signingOrder!: number;

  @Column({ type: 'varchar', length: 16, default: DocumentPartyStatus.PENDING, name: 'status' })
  status!: DocumentPartyStatus;

  @Column({ type: 'timestamptz', nullable: true, name: 'invited_at' })
  invitedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'last_reminded_at' })
  lastRemindedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'viewed_at' })
  viewedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'signed_at' })
  signedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'declined_at' })
  declinedAt?: Date | null;

  @Column({ type: 'varchar', length: 1000, nullable: true, name: 'decline_reason' })
  declineReason?: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'method' })
  method?: DocumentSignatureMethod | null;

  /** SHA-256 (hex) of the external signing link token. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'access_token_hash' })
  accessTokenHash?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'access_token_expires_at' })
  accessTokenExpiresAt?: Date | null;

  /** Current emailed confirmation code (AES-256-GCM). */
  @Column({ type: 'text', nullable: true, name: 'otp_code', transformer: createAes256GcmTransformer() })
  otpCode?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'otp_expires_at' })
  otpExpiresAt?: Date | null;

  @Column({ type: 'int', default: 0, name: 'otp_failed_attempts' })
  otpFailedAttempts!: number;

  /** SHA-256 (hex) of the one-time confirmation token issued after a verified code / step-up. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'confirmation_token_hash' })
  confirmationTokenHash?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'confirmation_expires_at' })
  confirmationExpiresAt?: Date | null;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'confirmation_method' })
  confirmationMethod?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'replaced_by_party_id' })
  replacedByPartyId?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
