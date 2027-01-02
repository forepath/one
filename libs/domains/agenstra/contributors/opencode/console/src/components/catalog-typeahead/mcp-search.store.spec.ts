import { TestBed } from '@angular/core/testing';

import { CATALOG_SEARCH_DELAY_MS, CATALOG_SEARCH_LIMIT } from '../../constants/editor.constants';
import { createEditor } from '../../testing/editor.testing';
import { CatalogStore } from '../configuration-editor/catalog.store';

import { McpSearchStore } from './mcp-search.store';

describe('McpSearchStore', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('offers servers that are allowed and not in use yet', () => {
    const { facade } = createEditor({
      config: {
        mcp_deny: ['io.example/nothing'],
        mcp: { servers: { io_example__files: { registry: 'io.example/files' } } },
      },
    });
    const search = TestBed.inject(McpSearchStore);

    search.search('servers', 'io');
    jest.advanceTimersByTime(CATALOG_SEARCH_DELAY_MS);

    expect(facade.searchMcpServers).toHaveBeenCalledWith('io', CATALOG_SEARCH_LIMIT);
    expect(search.listSuggestions('servers').map(({ name }) => name)).toContain('io.example/linear');
    expect(search.listSuggestions('servers').map(({ name }) => name)).not.toContain('io.example/nothing');
    expect(search.listSuggestions('mcp_deny').map(({ name }) => name)).toEqual([
      'io.example/files',
      'io.example/linear',
    ]);
    expect(TestBed.inject(CatalogStore).builtinMcpServersCatalog()).toHaveLength(3);
    expect(search.describe(search.listSuggestions('mcp_deny')[0]).key).toBe('io.example/files');
  });
});
