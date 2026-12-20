import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { TemplateDefinition } from '../utils/document-definition.types';

/** Archived artefacts of one language of a template version (each sealed, with its own Document ID). */
export interface TemplateVersionArtifact {
  pdfStorageKey: string;
  pdfStoredFileId: string;
  pdfDocumentId: string;
  jsonStorageKey: string;
  jsonStoredFileId: string;
  jsonDocumentId: string;
}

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
