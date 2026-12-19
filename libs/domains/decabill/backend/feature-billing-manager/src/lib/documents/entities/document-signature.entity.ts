import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { DocumentSignatureMethod, DocumentSignerAuthMethod } from '../constants/document.constants';

/**
 * Permanent evidence of one signature (stays after completion): who signed what, when, where and how, with the key
 * that signed. `signed_hash` is SHA-256 over the content PDF hash and the party's field values; `detached_signature`
 * is the signer key's signature over it (verifiable with the certificate of `signing_key_id`).
 */
@Entity('billing_document_signatures')
@Index('idx_billing_document_signatures_document', ['documentId'])
@Index('uq_billing_document_signatures_party', ['partyId'], { unique: true })
export class DocumentSignatureEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'document_id' })
  documentId!: string;

  @Column({ type: 'uuid', name: 'party_id' })
  partyId!: string;

  @Column({ type: 'uuid', name: 'signing_key_id' })
  signingKeyId!: string;

  @Column({ type: 'varchar', length: 64, name: 'certificate_serial' })
  certificateSerial!: string;

  @Column({ type: 'varchar', length: 80, name: 'key_fingerprint' })
  keyFingerprint!: string;

  @Column({ type: 'varchar', length: 64, name: 'content_sha256' })
  contentSha256!: string;

  @Column({ type: 'varchar', length: 64, name: 'signed_hash' })
  signedHash!: string;

  @Column({ type: 'text', name: 'detached_signature' })
  detachedSignature!: string;

  @Column({ type: 'uuid', nullable: true, name: 'signature_image_stored_file_id' })
  signatureImageStoredFileId?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'signature_image_storage_key' })
  signatureImageStorageKey?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'initials_image_stored_file_id' })
  initialsImageStoredFileId?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'initials_image_storage_key' })
  initialsImageStorageKey?: string | null;

  @Column({ type: 'varchar', length: 200, name: 'signer_name' })
  signerName!: string;

  @Column({ type: 'varchar', length: 255, name: 'signer_email' })
  signerEmail!: string;

  @Column({ type: 'varchar', length: 200, nullable: true, name: 'location' })
  location?: string | null;

  @Column({ type: 'varchar', length: 64, name: 'time_zone' })
  timeZone!: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'ip_address' })
  ipAddress?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'user_agent' })
  userAgent?: string | null;

  @Column({ type: 'varchar', length: 24, name: 'auth_method' })
  authMethod!: DocumentSignerAuthMethod;

  @Column({ type: 'text', name: 'consent_text' })
  consentText!: string;

  @Column({ type: 'varchar', length: 64, name: 'consent_version' })
  consentVersion!: string;

  @Column({ type: 'varchar', length: 16, name: 'method' })
  method!: DocumentSignatureMethod;

  @Column({ type: 'uuid', nullable: true, name: 'paper_scan_stored_file_id' })
  paperScanStoredFileId?: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true, name: 'paper_scan_storage_key' })
  paperScanStorageKey?: string | null;

  /** Employee who uploaded a paper signature on the signer's behalf. */
  @Column({ type: 'uuid', nullable: true, name: 'uploaded_by_user_id' })
  uploadedByUserId?: string | null;

  @Column({ type: 'timestamptz', name: 'signed_at' })
  signedAt!: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
