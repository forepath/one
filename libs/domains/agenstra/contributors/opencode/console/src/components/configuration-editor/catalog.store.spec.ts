import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { CatalogStore } from './catalog.store';

describe('CatalogStore', () => {
  it('looks up the providers and servers of the configuration', () => {
    const { facade } = createEditor({
      config: {
        model: 'acme/one',
        providers: { openai: {} },
        disabled_providers: ['plain'],
        model_deny: ['anthropic/sonnet'],
        mcp: { servers: { io__example: {}, own: { registry: 'io.example/linear' } } },
        mcp_allow: ['io.example/files', 'custom'],
      },
    });
    const idsOf = (find: jest.Mock) => find.mock.calls.map(([id]) => id as string).sort();

    expect(idsOf(facade.findProvider)).toEqual(['acme', 'anthropic', 'openai', 'plain']);
    expect(idsOf(facade.findMcpServer)).toEqual(
      expect.arrayContaining(['io.example/files', 'io.example/linear', 'io/example']),
    );
    expect(facade.searchProviders).toHaveBeenCalledWith(undefined, 100);
  });

  it('sorts by name and keeps each entry once', () => {
    createEditor();
    const catalog = TestBed.inject(CatalogStore);

    catalog.keepProviders([{ id: 'openai', name: 'A new name', env: [], models: [] }]);
    catalog.keepMcpServers([
      { name: 'b', title: 'Zed', description: '', version: '1', status: 'active', packages: [], remotes: [] },
      { name: 'a', title: '', description: '', version: '1', status: 'active', packages: [], remotes: [] },
    ]);

    expect(catalog.builtinProvidersCatalog().map(({ name }) => name)).toEqual(['A new name', 'Anthropic', 'Plain']);
    expect(catalog.builtinMcpServersCatalog().map(({ title }) => title)).toEqual(['a', 'Zed']);
  });
});
