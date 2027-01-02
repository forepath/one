import type { DocumentFieldType } from '../constants/documents.constants';

import type { BuildingBlockContent, DocumentLanguage, TemplateDefinition } from './document-definition.types';

export interface CreateDocumentBuildingBlockDto {
  name: string;
  category?: string;
  locked?: boolean;
  content?: BuildingBlockContent;
}

export interface UpdateDocumentBuildingBlockDto {
  name?: string;
  category?: string | null;
  locked?: boolean;
  content?: BuildingBlockContent;
}

export interface DocumentBuildingBlockListItem {
  id: string;
  number: string;
  name: string;
  category: string | null;
  locked: boolean;
  languages: DocumentLanguage[];
  currentVersion: number;
  currentVersionId: string | null;
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface DocumentBuildingBlockResponse extends DocumentBuildingBlockListItem {
  /** Send it back in the header `X-Entry-Version` when saving. Not the number of a published version. */
  entryVersion: string;
  content: BuildingBlockContent;
  validationErrors: string[];
  publishedContent: BuildingBlockContent | null;
}

export interface PaginatedDocumentBuildingBlocksResponse {
  items: DocumentBuildingBlockListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DocumentBuildingBlockVersionResponse {
  id: string;
  blockId: string;
  number: string;
  version: number;
  languages: DocumentLanguage[];
  content: BuildingBlockContent;
  publishedByUserId: string | null;
  publishedAt: string;
}

export interface CreateDocumentTemplateDto {
  name: string;
  description?: string;
  definition?: TemplateDefinition;
}

export interface UpdateDocumentTemplateDto {
  name?: string;
  description?: string | null;
  definition?: TemplateDefinition;
}

export interface DocumentTemplateListItem {
  id: string;
  number: string;
  name: string;
  description: string | null;
  languages: DocumentLanguage[];
  currentVersion: number;
  currentVersionId: string | null;
  publishedLanguages: DocumentLanguage[];
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface DocumentTemplateResponse extends DocumentTemplateListItem {
  /** Send it back in the header `X-Entry-Version` when saving. Not the number of a published version. */
  entryVersion: string;
  definition: TemplateDefinition;
  validationErrors: string[];
}

export interface PaginatedDocumentTemplatesResponse {
  items: DocumentTemplateListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DocumentTemplateVersionArtifact {
  language: DocumentLanguage;
  specimenDocumentId: string;
  specimenStoredFileId: string;
  definitionDocumentId: string;
  definitionStoredFileId: string;
}

export interface DocumentTemplateVersionResponse {
  id: string;
  templateId: string;
  number: string;
  version: number;
  languages: DocumentLanguage[];
  definition: TemplateDefinition;
  buildingBlockVersions: Record<string, string>;
  artifacts: DocumentTemplateVersionArtifact[];
  publishedByUserId: string | null;
  publishedAt: string;
}

/** List query of templates and building blocks. */
export interface DocumentAuthoringListParams {
  limit?: number;
  offset?: number;
  search?: string;
  includeArchived?: boolean;
}

/** An existing signature field of an uploaded PDF (normalized), offered as a signature field. */
export interface SuggestedPdfField {
  type: DocumentFieldType;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string | null;
}

export interface DocumentSourceUploadResult {
  storedFileId: string;
  pageCount: number;
  fileName: string;
  suggestedFields?: SuggestedPdfField[];
}
