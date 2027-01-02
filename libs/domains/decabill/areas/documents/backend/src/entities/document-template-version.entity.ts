import type { TemplateDefinition } from '@decabill/documents-api';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { TemplateVersionArtifact } from '../types/template-version-artifacts.types';

/**
 * Immutable published template version (`TPL-000012 v3`): the frozen definition with the exact building block
 * versions, plus per language a specimen PDF and the definition JSON archived in `documents/templates`.
 */
@Entity('billing_document_template_versions')
@Index('uq_billing_document_template_versions', ['templateId', 'version'], { unique: true })
export class DocumentTemplateVersionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'template_id' })
  templateId!: string;

  @Column({ type: 'int', name: 'version' })
  version!: number;

  @Column({ type: 'jsonb', name: 'definition' })
  definition!: TemplateDefinition;

  /** Building block versions used: block id -> version id. */
  @Column({ type: 'jsonb', name: 'building_block_versions' })
  buildingBlockVersions!: Record<string, string>;

  @Column({ type: 'jsonb', name: 'artifacts' })
  artifacts!: Partial<Record<string, TemplateVersionArtifact>>;

  @Column({ type: 'uuid', nullable: true, name: 'published_by_user_id' })
  publishedByUserId?: string | null;

  @CreateDateColumn({ name: 'published_at', type: 'timestamptz' })
  publishedAt!: Date;
}
