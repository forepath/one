import { OpencodeMcpServersSearch } from './opencode-mcp-servers.search';

describe('OpencodeMcpServersSearch', () => {
  it('lists the catalog part by part for the index', async () => {
    const listForIndex = jest.fn(async () => [{ name: 'io.example/fs', title: 'Files' }]);
    const search = new OpencodeMcpServersSearch({ listForIndex } as never);

    expect(search.entityType).toBe('opencode-mcp-servers');
    await expect(search.listDocuments(100, 50)).resolves.toEqual([
      expect.objectContaining({ id: 'io.example/fs', entityType: 'opencode-mcp-servers', instanceScoped: true }),
    ]);
    expect(listForIndex).toHaveBeenCalledWith(100, 50);
  });
});
