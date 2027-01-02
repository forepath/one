import { fakeOpenSearch, fakeSource } from '../testing/search-index.testing';

import { SearchIndexService } from './search-index.service';

describe('SearchIndexService', () => {
  const mappings = { properties: {} };
  const invoices = fakeSource('invoices');
  const create = (openSearch = fakeOpenSearch(), options = {}, sources = [invoices]) =>
    new SearchIndexService(openSearch as never, { mappings, ...options }, { listSources: () => sources });
  const withTenants = { tenantId: () => 'tenant-a' };

  it('creates an index once and writes the document', async () => {
    const openSearch = fakeOpenSearch();
    const service = create(openSearch);

    await service.upsert('invoices', { id: 'i-1' });
    await service.delete('invoices', 'i-2');

    expect(openSearch.ensureIndex).toHaveBeenCalledTimes(1);
    expect(openSearch.ensureIndex).toHaveBeenCalledWith('test-invoices', mappings);
    expect(openSearch.indexDocument).toHaveBeenCalledWith('test-invoices', 'i-1', { id: 'i-1' });
    expect(openSearch.deleteDocument).toHaveBeenCalledWith('test-invoices', 'i-2');
  });

  it('lets the source complete a document', async () => {
    const openSearch = fakeOpenSearch();
    const source = fakeSource('subscriptions', { complete: async (document) => ({ ...document, names: 'Shop' }) });

    await create(openSearch, {}, [source]).upsert('subscriptions', { id: 's-1' });

    expect(openSearch.indexDocument).toHaveBeenCalledWith('test-subscriptions', 's-1', { id: 's-1', names: 'Shop' });
  });

  it('does nothing while the index is switched off', async () => {
    const openSearch = fakeOpenSearch(false);
    const service = create(openSearch);

    await service.upsert('invoices', { id: 'i-1' });
    await service.bulkUpsert('invoices', [{ id: 'i-1' }]);
    await service.delete('invoices', 'i-1');

    expect(service.isEnabled()).toBe(false);
    await expect(service.searchIds('invoices', 'x')).resolves.toBeNull();
    await expect(service.searchIdsOrThrow('invoices', 'x')).resolves.toEqual({ ids: [], total: 0 });
    await expect(service.reindexPage('invoices', 0)).resolves.toEqual({ processed: 0, hasMore: false });
    expect(openSearch.ensureIndex).not.toHaveBeenCalled();
  });

  it('searches the fields of the source, always within the tenant', async () => {
    const openSearch = fakeOpenSearch();
    const service = create(openSearch, withTenants);

    await expect(service.searchIds('invoices', 'acme', { limit: 5, offset: 10 })).resolves.toEqual({
      ids: ['a', 'b'],
      total: 2,
    });
    expect(openSearch.search).toHaveBeenCalledWith({
      index: 'test-invoices',
      query: 'acme',
      fields: ['name', 'id'],
      filters: { tenantId: 'tenant-a' },
      from: 10,
      size: 5,
    });

    await service.searchIds('invoices', 'acme', { tenantId: 'b', fields: ['id'], extraFilters: { userId: 'u' } });
    expect(openSearch.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ fields: ['id'], filters: { tenantId: 'b', userId: 'u' } }),
    );
  });

  it('leaves a failed search to the caller, or passes the failure on', async () => {
    const openSearch = fakeOpenSearch();

    openSearch.search.mockRejectedValue(new Error('down'));

    await expect(create(openSearch).searchIds('invoices', 'x')).resolves.toBeNull();
    await expect(create(openSearch).searchIdsOrThrow('invoices', 'x')).rejects.toThrow('down');
  });

  it('only logs when a scheduled change fails', async () => {
    const openSearch = fakeOpenSearch();
    const service = create(openSearch);
    const warn = jest.spyOn(service['logger'], 'warn').mockImplementation();

    openSearch.indexDocument.mockRejectedValue(new Error('down'));
    openSearch.deleteDocument.mockRejectedValue(new Error('down'));
    service.scheduleUpsert('invoices', { id: 'i-1' });
    service.scheduleDelete('invoices', 'i-2');
    await new Promise(setImmediate);

    expect(warn.mock.calls.flat().sort()).toEqual([
      'Search delete failed for invoices/i-2: down',
      'Search upsert failed for invoices/i-1: down',
    ]);
  });

  it('rebuilds page by page until a page is not full', async () => {
    const openSearch = fakeOpenSearch();
    const listDocuments = jest.fn(async () => [{ id: 'a' }, { id: 'b' }]);
    const service = create(openSearch, withTenants, [fakeSource('invoices', { listDocuments })]);

    await expect(service.reindexPage('invoices', 4, 2)).resolves.toEqual({ processed: 2, hasMore: true });
    await expect(service.reindexPage('invoices', 4)).resolves.toEqual({ processed: 2, hasMore: false });
    expect(listDocuments).toHaveBeenCalledWith({ tenantId: 'tenant-a', offset: 4, limit: 2 });
    expect(openSearch.bulkUpsert).toHaveBeenCalledWith('test-invoices', [
      { id: 'a', document: { id: 'a' } },
      { id: 'b', document: { id: 'b' } },
    ]);
  });

  it('creates the index of a kind without records and knows no other kinds', async () => {
    const openSearch = fakeOpenSearch();
    const service = create(openSearch);

    await service.reindexPage('invoices', 0);
    await expect(service.reindexPage('unknown', 0)).resolves.toEqual({ processed: 0, hasMore: false });

    expect(service.listEntityTypes()).toEqual(['invoices']);
    expect(openSearch.ensureIndex.mock.calls).toEqual([['test-invoices', mappings]]);
    expect(openSearch.bulkUpsert).not.toHaveBeenCalled();
  });

  it('works without sources', () => {
    const service = new SearchIndexService(fakeOpenSearch() as never, { mappings });

    expect(service.listEntityTypes()).toEqual([]);
  });
});
