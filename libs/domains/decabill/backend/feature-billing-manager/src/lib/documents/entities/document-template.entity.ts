import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { TemplateDefinition } from '../utils/document-definition.types';

/** Document template (`TPL-000001`): multi-language definition edited as a draft, published as immutable versions. */
@Entity('billing_document_templates')
@Index('idx_billing_document_templates_tenant', ['tenantId', 'archivedAt'])
export class DocumentTemplateEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 32, name: 'number' })
  number!: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'number_scope' })
  numberScope?: string | null;

  /** Internal name in lists (the printed title is part of the definition). */
  @Column({ type: 'varchar', length: 200, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 1000, nullable: true, name: 'description' })
  description?: string | null;

  @Column({ type: 'jsonb', name: 'draft_definition' })
  draftDefinition!: TemplateDefinition;

  @Column({ type: 'uuid', nullable: true, name: 'current_version_id' })
  currentVersionId?: string | null;

  @Column({ type: 'int', default: 0, name: 'current_version' })
  currentVersion!: number;

  @Column({ type: 'boolean', default: true, name: 'has_unpublished_changes' })
  hasUnpublishedChanges!: boolean;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true, name: 'archived_at' })
  archivedAt?: Date | null;
}
