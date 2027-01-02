import {
  type HostQuickSearchSource,
  ofTenant,
  type QuickSearchEntity,
} from '@forepath/decabill/backend/util-contributor-host';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { DocumentBuildingBlockEntity } from '../../documents/entities/document-building-block.entity';
import { DocumentTemplateEntity } from '../../documents/entities/document-template.entity';
import { DocumentEntity } from '../../documents/entities/document.entity';
import { DocumentsRepository } from '../../documents/repositories/documents.repository';

function documentMasters(
  type: 'document-templates' | 'document-building-blocks',
  entity: QuickSearchEntity,
): HostQuickSearchSource {
  return {
    type,
    area: 'admin',
    scopes: ['documents:admin'],
    scoped: (context) => ofTenant(entity, 'entry')(context).andWhere('entry.archived_at IS NULL'),
    select: { id: 'entry.id', title: 'entry.name', subtitle: 'entry.number', number: 'entry.number' },
    columns: ['entry.name', 'entry.number'],
    orderBy: 'entry.updated_at',
    index: { entityType: type, idColumn: 'entry.id', fields: ['number', 'name'] },
  };
}

export const documentQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'documents',
    area: 'customer',
    scopes: ['documents:read'],
    // Same rows as the customer's documents page (signing party, copy recipient, shared); never drafts.
    scoped: (context) =>
      new DocumentsRepository(context.dataSource.getRepository(DocumentEntity)).customerQuery(
        context.userId ?? '',
      ) as unknown as SelectQueryBuilder<ObjectLiteral>,
    select: { id: 'document.id', title: 'document.title', subtitle: 'document.number', number: 'document.number' },
    columns: ['document.title', 'document.number'],
    orderBy: 'document.created_at',
  },
  {
    type: 'documents',
    area: 'admin',
    scopes: ['documents:admin'],
    scoped: ofTenant(DocumentEntity, 'document'),
    select: { id: 'document.id', title: 'document.title', subtitle: 'document.number', number: 'document.number' },
    columns: ['document.title', 'document.number'],
    orderBy: 'document.created_at',
    index: { entityType: 'documents', idColumn: 'document.id', fields: ['number', 'title'] },
  },
  documentMasters('document-templates', DocumentTemplateEntity),
  documentMasters('document-building-blocks', DocumentBuildingBlockEntity),
];
