import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { BuildingBlockContent } from '../utils/document-definition.types';

/** Immutable published version of a building block. */
@Entity('billing_document_building_block_versions')
@Index('uq_billing_document_building_block_versions', ['blockId', 'version'], { unique: true })
export class DocumentBuildingBlockVersionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'block_id' })
  blockId!: string;

  @Column({ type: 'int', name: 'version' })
  version!: number;

  @Column({ type: 'jsonb', name: 'content' })
  content!: BuildingBlockContent;

  @Column({ type: 'uuid', nullable: true, name: 'published_by_user_id' })
  publishedByUserId?: string | null;

  @CreateDateColumn({ name: 'published_at', type: 'timestamptz' })
  publishedAt!: Date;
}
