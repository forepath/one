import type { SearchDocument, SearchIndexSource, SearchKind } from '@forepath/search-index-api';
import type { DataSource, EntityTarget, FindManyOptions, ObjectLiteral } from 'typeorm';

/** Reads the records of a tenant page by page, oldest first. */
export const tenantIndexSource = <T extends ObjectLiteral>(
  dataSource: DataSource,
  kind: SearchKind,
  entity: EntityTarget<T>,
  toDocument: (row: T) => SearchDocument,
): SearchIndexSource => ({
  kind,
  listDocuments: async ({ tenantId, offset, limit }) => {
    const options = { where: { tenantId }, order: { createdAt: 'ASC' }, skip: offset, take: limit };
    const rows = await dataSource.getRepository(entity).find(options as unknown as FindManyOptions<T>);

    return rows.map((row) => toDocument(row));
  },
});
