import { OpencodeProvidersSearch } from './opencode-providers.search';

describe('OpencodeProvidersSearch', () => {
  it('lists the catalog part by part for the index', async () => {
    const listForIndex = jest.fn(async () => [{ id: 'openai', name: 'OpenAI', env: [], models: [] }]);
    const search = new OpencodeProvidersSearch({ listForIndex } as never);

    expect(search.entityType).toBe('opencode-providers');
    await expect(search.listDocuments(100, 50)).resolves.toEqual([
      expect.objectContaining({ id: 'openai', entityType: 'opencode-providers', instanceScoped: true }),
    ]);
    expect(listForIndex).toHaveBeenCalledWith(100, 50);
  });
});
