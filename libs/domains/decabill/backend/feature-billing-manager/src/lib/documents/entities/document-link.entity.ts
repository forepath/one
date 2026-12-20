import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { DocumentLinkType } from '../constants/document.constants';

/** Link between a document and a business object (offer, subscription, profile, ...); reverse lookup by target. */
@Entity('billing_document_links')
@Index('uq_billing_document_links', ['documentId', 'linkType', 'targetId'], { unique: true })
@Index('idx_billing_document_links_target', ['tenantId', 'linkType', 'targetId'])
export class DocumentLinkEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'document_id' })
  documentId!: string;

  @Column({ type: 'varchar', length: 32, name: 'link_type' })
  linkType!: DocumentLinkType;

  @Column({ type: 'uuid', name: 'target_id' })
  targetId!: string;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
