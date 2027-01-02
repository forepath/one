import type { SearchIndexSource } from '@forepath/search-index-api';

type FakedMethod =
  | 'isEnabled'
  | 'indexName'
  | 'ensureIndex'
  | 'indexDocument'
  | 'bulkUpsert'
  | 'deleteDocument'
  | 'search';

/** OpenSearch without a server. */
export const fakeOpenSearch = (enabled = true): Record<FakedMethod, jest.Mock> => ({
  isEnabled: jest.fn(() => enabled),
  indexName: jest.fn((entityType: string) => `test-${entityType}`),
  ensureIndex: jest.fn(async () => undefined),
  indexDocument: jest.fn(async () => undefined),
  bulkUpsert: jest.fn(async () => undefined),
  deleteDocument: jest.fn(async () => undefined),
  search: jest.fn(async () => ({ hits: [{ id: 'a' }, { id: '' }, { id: 'b' }], total: 2 })),
});

export const fakeSource = (entityType: string, source: Partial<SearchIndexSource> = {}): SearchIndexSource => ({
  kind: { entityType, fields: ['name', 'id'] },
  listDocuments: jest.fn(async () => []),
  ...source,
});
