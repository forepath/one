import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { DocumentBuildingBlockEntity } from '../../documents/entities/document-building-block.entity';
import { DocumentTemplateEntity } from '../../documents/entities/document-template.entity';
import { DocumentEntity } from '../../documents/entities/document.entity';
import { tenantIndexSource } from '../utils/search-rows.utils';

import {
  mapDocumentBuildingBlockToSearchDocument,
  mapDocumentTemplateToSearchDocument,
  mapDocumentToSearchDocument,
} from './documents-search-document.utils';
import {
  DOCUMENTS_SEARCH,
  DOCUMENT_BUILDING_BLOCKS_SEARCH,
  DOCUMENT_TEMPLATES_SEARCH,
} from './documents-search.constants';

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
