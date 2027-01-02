import type { DocumentDefinition } from '@decabill/documents-api';
import { type TemplateDefinition } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

import type { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import type { DocumentTemplateEntity } from '../entities/document-template.entity';

/** Result of {@link DocumentTemplatesService.instantiate}. */
export interface InstantiatedTemplate {
  title: string;
  /** Single-language definition; building blocks stay references (drafts follow their latest version). */
  definition: DocumentDefinition;
  templateId: string;
  templateVersionId: string;
  templateNumber: string;
  version: number;
}

/** One language of a version that is about to be published. */
export interface TemplateArchiveInput {
  tenantId: string;
  template: DocumentTemplateEntity;
  definition: TemplateDefinition;
  language: OutputLanguage;
  version: number;
  publishedAt: Date;
  blockVersions: Map<string, DocumentBuildingBlockVersionEntity>;
  pinned: Record<string, string>;
}
