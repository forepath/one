import type { DocumentStatus } from '@decabill/documents-api';

import type { DocumentEntity } from '../entities/document.entity';

export interface TemplateListParams {
  limit: number;
  offset: number;
  search?: string;
  includeArchived?: boolean;
}

export interface BuildingBlockListParams {
  limit: number;
  offset: number;
  search?: string;
  includeArchived?: boolean;
}

export interface AdminDocumentListParams {
  limit: number;
  offset: number;
  status?: DocumentStatus;
  search?: string;
  /** Restrict to these ids (documents linked to a target). */
  ids?: string[];
}

export interface CustomerDocumentListParams {
  limit: number;
  offset: number;
  status?: DocumentStatus;
  search?: string;
}

export interface DocumentListPage {
  items: DocumentEntity[];
  total: number;
}
