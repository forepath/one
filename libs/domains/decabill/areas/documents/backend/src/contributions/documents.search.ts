import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import {
  DOCUMENT_BUILDING_BLOCKS_SEARCH,
  DOCUMENT_TEMPLATES_SEARCH,
  DOCUMENTS_SEARCH,
} from '../constants/documents-search.constants';
import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentEntity } from '../entities/document.entity';
import {
  mapDocumentBuildingBlockToSearchDocument,
  mapDocumentTemplateToSearchDocument,
  mapDocumentToSearchDocument,
} from '../utils/documents-search-document.utils';
import { tenantIndexSource } from '../utils/search-rows.utils';

export const documentIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  tenantIndexSource(dataSource, DOCUMENTS_SEARCH, DocumentEntity, mapDocumentToSearchDocument),
  tenantIndexSource(dataSource, DOCUMENT_TEMPLATES_SEARCH, DocumentTemplateEntity, mapDocumentTemplateToSearchDocument),
  tenantIndexSource(
    dataSource,
    DOCUMENT_BUILDING_BLOCKS_SEARCH,
    DocumentBuildingBlockEntity,
    mapDocumentBuildingBlockToSearchDocument,
  ),
];
