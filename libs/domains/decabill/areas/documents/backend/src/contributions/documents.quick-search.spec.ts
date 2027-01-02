import { documentQuickSearchSources } from './documents.quick-search';

describe('documentQuickSearchSources', () => {
  const sources = documentQuickSearchSources();

  it('offers documents to customers and everything to the administration', () => {
    expect(sources.map(({ type, area, scopes }) => [type, area, scopes])).toEqual([
      ['documents', 'customer', ['documents:read']],
      ['documents', 'admin', ['documents:admin']],
      ['document-templates', 'admin', ['documents:admin']],
      ['document-building-blocks', 'admin', ['documents:admin']],
    ]);
  });

  it('only searches customer documents in the database, because the index does not know who signs', () => {
    expect(sources.map(({ index }) => index?.entityType)).toEqual([
      undefined,
      'documents',
      'document-templates',
      'document-building-blocks',
    ]);
  });
});
