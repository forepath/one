import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { DocumentBuildingBlockEntity } from '../../documents/entities/document-building-block.entity';
import type { DocumentTemplateEntity } from '../../documents/entities/document-template.entity';
import type { DocumentEntity } from '../../documents/entities/document.entity';

/** Signable documents: number, title, status, language and the owning customer (no party names or emails). */
export function mapDocumentToSearchDocument(
  document: Pick<DocumentEntity, 'id' | 'tenantId' | 'number' | 'title' | 'status' | 'language' | 'customerUserId'>,
): TenantSearchDocument {
  return toSearchDocument('documents', document, {
    number: document.number,
    title: document.title,
    status: document.status,
    language: document.language,
    customerUserId: document.customerUserId,
  });
}

export function mapDocumentTemplateToSearchDocument(
  template: Pick<DocumentTemplateEntity, 'id' | 'tenantId' | 'number' | 'name'>,
): TenantSearchDocument {
  return toSearchDocument('document-templates', template, {
    number: template.number,
    name: template.name,
  });
}

export function mapDocumentBuildingBlockToSearchDocument(
  block: Pick<DocumentBuildingBlockEntity, 'id' | 'tenantId' | 'number' | 'name' | 'category'>,
): TenantSearchDocument {
  return toSearchDocument('document-building-blocks', block, {
    number: block.number,
    name: block.name,
    category: block.category,
  });
}
