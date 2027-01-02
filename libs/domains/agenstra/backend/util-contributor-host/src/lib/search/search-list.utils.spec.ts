import { buildSearchTermCondition, findSearchIds, hydrateBySearchIds, sanitizeListSearch } from './search-list.utils';

describe('sanitizeListSearch', () => {
  it('trims and cuts the term', () => {
    expect(sanitizeListSearch('  hello  ')).toBe('hello');
    expect(sanitizeListSearch('x'.repeat(250))).toHaveLength(200);
    expect(sanitizeListSearch('   ')).toBeUndefined();
  });
});

describe('buildSearchTermCondition', () => {
  it('compares each column with the escaped term', () => {
    expect(buildSearchTermCondition(['p.name', 'p.id'], ' 50%_a\\b ')).toEqual({
      condition: '(p.name ILIKE :agenstraSearchTerm OR p.id ILIKE :agenstraSearchTerm)',
      parameters: { agenstraSearchTerm: '%50\\%\\_a\\\\b%' },
    });
  });

  it('is missing without a term or a column', () => {
    expect(buildSearchTermCondition(['p.name'], '  ')).toBeNull();
    expect(buildSearchTermCondition([], 'term')).toBeNull();
  });
});

describe('findSearchIds', () => {
  const params = { entityType: 'acme-models', query: ' gpt ', instanceScoped: true };

  it('asks the index with the trimmed term', async () => {
    const index = { isEnabled: () => true, searchIds: jest.fn().mockResolvedValue({ ids: ['a'], total: 1 }) };

    await expect(findSearchIds(index, params)).resolves.toEqual({ ids: ['a'], total: 1 });
    expect(index.searchIds).toHaveBeenCalledWith({ ...params, query: 'gpt' });
  });

  it('finds nothing without an index, and tells when the index fails', async () => {
    const logger = { warn: jest.fn() };
    const searchIds = jest.fn().mockRejectedValue(new Error('down'));

    await expect(findSearchIds({ isEnabled: () => false, searchIds }, params, logger)).resolves.toBeNull();
    expect(searchIds).not.toHaveBeenCalled();
    await expect(findSearchIds({ isEnabled: () => true, searchIds }, params, logger)).resolves.toBeNull();
    expect(logger.warn).toHaveBeenCalledWith('OpenSearch acme-models lookup failed, falling back to ILIKE: down');
  });
});

describe('hydrateBySearchIds', () => {
  const load = jest.fn(async () => [{ key: 'b' }, { key: 'a' }]);
  const idOf = ({ key }: { key: string }): string => key;

  it('keeps the order of the search and leaves out what is gone', async () => {
    await expect(hydrateBySearchIds({ ids: ['a', 'gone', 'b'], total: 9 }, load, idOf)).resolves.toEqual({
      items: [{ key: 'a' }, { key: 'b' }],
      total: 9,
    });
  });

  it('only searches the database when the index has no answer', async () => {
    load.mockClear();

    await expect(hydrateBySearchIds(null, load, idOf)).resolves.toBeNull();
    await expect(hydrateBySearchIds({ ids: [], total: 0 }, load, idOf)).resolves.toBeNull();
    await expect(hydrateBySearchIds({ ids: [], total: 3 }, load, idOf)).resolves.toEqual({ items: [], total: 3 });
    expect(load).not.toHaveBeenCalled();
  });
});
