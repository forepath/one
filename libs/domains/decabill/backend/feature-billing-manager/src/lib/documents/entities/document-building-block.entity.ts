import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { BuildingBlockContent } from '../utils/document-definition.types';

/**
 * Reusable text building block (`BLK-000001`): multi-language markdown with role placeholder fields. Edited as a
 * draft; publishing creates an immutable version. Drafts and templates use the latest published version; sending a
 * document freezes the exact version.
 */
@Entity('billing_document_building_blocks')
@Index('idx_billing_document_building_blocks_tenant', ['tenantId', 'archivedAt'])
export class DocumentBuildingBlockEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 32, name: 'number' })
  number!: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'number_scope' })
  numberScope?: string | null;

  /** Internal name in lists (the printed title is part of the content). */
  @Column({ type: 'varchar', length: 200, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 100, nullable: true, name: 'category' })
  category?: string | null;

  /** Locked blocks cannot be edited inside a document (editable ones detach into a text block when changed). */
  @Column({ type: 'boolean', default: true, name: 'locked' })
  locked!: boolean;

  @Column({ type: 'jsonb', name: 'draft_content' })
  draftContent!: BuildingBlockContent;

  @Column({ type: 'uuid', nullable: true, name: 'current_version_id' })
  currentVersionId?: string | null;

  @Column({ type: 'int', default: 0, name: 'current_version' })
  currentVersion!: number;

  /** The draft differs from the current version. */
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
