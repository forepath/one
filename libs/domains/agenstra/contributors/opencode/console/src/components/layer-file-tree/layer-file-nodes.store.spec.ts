import { TestBed } from '@angular/core/testing';

import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';

import { LayerFileNodesStore } from './layer-file-nodes.store';

const entry = (path: string, entryKind = 'file') => ({ name: path.split('/').at(-1) as string, path, entryKind });

describe('LayerFileNodesStore', () => {
  const files = { listEntries: jest.fn() };
  const errors: (string | null)[] = [];
  let store: LayerFileNodesStore;

  beforeEach(async () => {
    const directories: Record<string, object[]> = {
      '.': [entry('docs', 'directory'), entry('a.md')],
      docs: [entry('docs/b.md'), entry('docs/deep', 'directory')],
      'docs/deep': [entry('docs/deep/c.md')],
    };

    errors.length = 0;
    files.listEntries.mockReset().mockImplementation(async (_target: unknown, path: string) => directories[path]);
    TestBed.configureTestingModule({
      providers: [LayerFileNodesStore, { provide: LayerFilesFacade, useValue: files }],
    });
    store = TestBed.inject(LayerFileNodesStore);
    store.connect({
      target: () => ({ scope: 'global', clientId: null }),
      root: () => '.',
      openPath: () => 'a.md',
      reportError: (message) => errors.push(message),
    });
    await store.loadRoot();
  });

  it('loads directories when they open', async () => {
    expect(store.nodes().map(({ path }) => path)).toEqual(['docs', 'a.md']);
    await store.openDirectory('docs');
    await store.openDirectory('docs/deep');

    expect(store.expandedPaths()).toEqual(['docs', 'docs/deep']);
    expect(store.findNode('docs/deep/c.md')?.type).toBe('file');
    expect(store.findNode('missing')).toBeNull();

    await store.openDirectory('docs');
    expect(files.listEntries).toHaveBeenCalledTimes(3);
  });

  it('opens and closes until only the wanted directories are open', async () => {
    store.showExpanded(['docs', 'a.md']);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.expandedPaths()).toEqual(['docs']);

    store.showExpanded([]);
    expect(store.expandedPaths()).toEqual([]);
    expect(store.findNode('docs')?.children).toBeUndefined();
  });

  it('loads the directories of changed entries again, each once', async () => {
    await store.openDirectory('docs');
    files.listEntries.mockClear();
    await store.refreshParents(['docs/b.md', 'docs/x.md', 'a.md']);

    expect(files.listEntries.mock.calls.map(([, path]) => path)).toEqual(['docs', '.']);
    expect(store.parentOf('a.md')).toBe('.');
  });

  it('shows why a directory could not be loaded', async () => {
    files.listEntries.mockRejectedValueOnce(new Error('Gone'));
    await store.openDirectory('docs');
    expect(errors.at(-1)).toBe('Gone');
    expect(store.expandedPaths()).toEqual([]);

    files.listEntries.mockRejectedValueOnce('Text');
    await store.loadRoot();
    expect(errors.at(-1)).toBe('Text');
    expect([store.nodes(), store.loading()]).toEqual([[], false]);
  });
});
