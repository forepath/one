import {
  builtinMcpServerOptionLabel,
  builtinModelLabel,
  builtinProviderLabel,
  normalizeCatalogMcpServer,
  normalizeCatalogProvider,
} from './catalog.utils';

describe('catalog utils', () => {
  it('completes entries of the catalogs', () => {
    expect(normalizeCatalogProvider({ id: 'a', name: 'A' })).toMatchObject({ env: [], models: [] });
    expect(
      normalizeCatalogMcpServer({ name: 'x/y', title: '', description: '', version: '1', status: 'active' }),
    ).toMatchObject({ title: 'x/y', description: 'x/y', packages: [], remotes: [] });
  });

  it('describes entries with their id', () => {
    expect(builtinProviderLabel({ id: 'a', name: 'A' })).toBe('A (a)');
    expect(builtinModelLabel({ id: 'm', name: 'M' })).toBe('M (m)');
    expect(builtinModelLabel({ id: 'm', name: 'm' })).toBe('m');
  });

  it('marks servers that should not be used any more', () => {
    const server = normalizeCatalogMcpServer({
      name: 'x/y',
      title: 'Y',
      description: '',
      version: '1',
      status: 'deprecated',
    });

    expect(builtinMcpServerOptionLabel(server)).toMatch(/ \(deprecated\)$/);
    expect(builtinMcpServerOptionLabel({ ...server, status: 'active' })).not.toContain('deprecated');
  });
});
