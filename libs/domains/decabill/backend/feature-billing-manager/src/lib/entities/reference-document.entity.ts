import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import { ReferenceDocumentOwner } from '../constants/customer-reference.constants';

/**
 * File backing a reference (signed purchase order, order e-document, delivery note): a customer reference registry
 * entry or a supplier invoice owns it. Stored in the signed file registry (`reference/documents`); the content type is
 * detected from the content. Documents of references in use by a final document cannot be deleted (archive).
 */
@Entity('billing_reference_documents')
@Index('IDX_billing_reference_documents_owner', ['ownerType', 'ownerId'])
export class ReferenceDocumentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 24, name: 'owner_type' })
  ownerType!: ReferenceDocumentOwner;

  @Column({ type: 'uuid', name: 'owner_id' })
  ownerId!: string;

  /** Customer of a `customer_reference` document (ownership checks); null for supplier documents. */
  @Column({ type: 'uuid', nullable: true, name: 'user_id' })
  userId?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'stored_file_id' })
  storedFileId?: string | null;

  @Column({ type: 'varchar', length: 512, name: 'storage_key' })
  storageKey!: string;

  @Column({ type: 'varchar', length: 255, name: 'file_name' })
  fileName!: string;

  @Column({ type: 'varchar', length: 128, name: 'content_type' })
  contentType!: string;

  @Column({ type: 'bigint', name: 'byte_size' })
  byteSize!: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'caption' })
  caption?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  @Column({ type: 'boolean', default: false, name: 'uploaded_by_admin' })
  uploadedByAdmin!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
