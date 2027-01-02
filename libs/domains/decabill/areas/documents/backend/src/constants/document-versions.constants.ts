import { version } from '@forepath/shared/backend/util-versions';

import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentEntity } from '../entities/document.entity';

/** A draft also consists of its parties. Saving them always sets the time of the document, and no job touches drafts. */
export const DOCUMENT_ENTRY_VERSION = version(DocumentEntity, ['status', 'updatedAt']);
export const DOCUMENT_TEMPLATE_ENTRY_VERSION = version(DocumentTemplateEntity, [
  'name',
  'description',
  'draftDefinition',
]);
export const DOCUMENT_BUILDING_BLOCK_ENTRY_VERSION = version(DocumentBuildingBlockEntity, [
  'name',
  'category',
  'locked',
  'draftContent',
]);
