import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';

import { LayerFileChangesStore } from './layer-file-changes.store';
import { LayerFileNodesStore } from './layer-file-nodes.store';

const TARGET = { scope: 'global' as const, clientId: null };

describe('LayerFileChangesStore', () => {
  const entries = [
    { name: 'docs', path: 'docs', entryKind: 'directory' },
    { name: 'a.md', path: 'a.md', entryKind: 'file' },
  ];
  const files = {
    listEntries: jest.fn(),
    findFile: jest.fn(),
    createFile: jest.fn(),
    saveFile: jest.fn(),
    deleteFile: jest.fn(),
  };
  const errors: (string | null)[] = [];
  let changes: LayerFileChangesStore;

  beforeEach(async () => {
    jest.resetAllMocks();
    errors.length = 0;
    files.listEntries.mockImplementation(async (_target: unknown, path: string) => (path === '.' ? entries : []));
    files.findFile.mockReturnValue(of({ content: 'text' }));
    files.createFile.mockImplementation((_target: unknown, path: string, entryKind: string) => of({ path, entryKind }));
    files.saveFile.mockReturnValue(of({}));
    files.deleteFile.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [LayerFileChangesStore, LayerFileNodesStore, { provide: LayerFilesFacade, useValue: files }],
    });
    const nodes = TestBed.inject(LayerFileNodesStore);

    nodes.connect({
      target: () => TARGET,
      root: () => '.',
      openPath: () => 'a.md',
      reportError: (message) => errors.push(message),
    });
    await nodes.loadRoot();
    changes = TestBed.inject(LayerFileChangesStore);
  });

  it('creates an entry with an allowed name', async () => {
    changes.startDraft('file', 'docs');

    for (const name of ['', '..', 'a/b', 'a\\b']) expect(await changes.saveDraft(name)).toBeNull();

    expect(await changes.saveDraft('new.md')).toEqual({ path: 'docs/new.md', entryKind: 'file' });
    expect(changes.selectedPaths()).toEqual(['docs/new.md']);
    expect(changes.draft()).toBeNull();

    changes.startDraft('directory', '');
    expect(changes.draft()).toEqual({ parentPath: '.', type: 'directory' });
    expect(await changes.saveDraft('more')).toBeNull();
    expect(files.createFile).toHaveBeenCalledTimes(2);
  });

  it('keeps the name and says why when creating fails', async () => {
    files.createFile.mockReturnValue(throwError(() => ({})));
    changes.startDraft('file', '.');
    await changes.saveDraft('new.md');

    expect(errors.at(-1)).toBe('Failed to save file');
    expect(changes.draft()).not.toBeNull();
    expect(changes.busy()).toBe(false);
  });

  it('deletes the selection or only one entry, and knows whether the open file is gone', async () => {
    changes.selectedPaths.set(['docs', 'docs/b.md']);
    expect(changes.pathsToDelete()).toEqual(['docs']);
    expect(changes.pathsToDelete('a.md')).toEqual(['a.md']);

    expect(await changes.deletePaths(['docs'])).toBe(false);
    expect(await changes.deletePaths(['a.md'])).toBe(true);
    expect(changes.selectedPaths()).toEqual([]);
  });

  it('copies into the selected directory and keeps the original', async () => {
    changes.selectedPaths.set(['a.md']);
    changes.takeSelection('copy');
    changes.selectedPaths.set(['docs']);
    await changes.paste();

    expect(files.createFile).toHaveBeenCalledWith(TARGET, 'docs/a.md', 'file', 'text');
    expect(files.deleteFile).not.toHaveBeenCalled();
    expect(changes.clipboard()).not.toBeNull();
  });

  it('moves an entry, over one that exists', async () => {
    files.createFile.mockReturnValue(throwError(() => new Error('Exists')));
    changes.selectedPaths.set(['a.md']);
    changes.takeSelection('cut');
    changes.selectedPaths.set(['docs']);
    await changes.paste();

    expect(files.saveFile).toHaveBeenCalledWith(TARGET, 'docs/a.md', 'text');
    expect(files.deleteFile).toHaveBeenCalledWith(TARGET, 'a.md');
    expect(changes.clipboard()).toBeNull();
  });

  it('does not move a directory into itself', async () => {
    changes.selectedPaths.set(['docs']);
    changes.takeSelection('cut');
    await changes.paste();

    expect(files.createFile).not.toHaveBeenCalled();
    expect(files.deleteFile).not.toHaveBeenCalled();
  });

  it('pastes nothing without a selection before', async () => {
    changes.takeSelection('copy');
    await changes.paste();

    expect(files.createFile).not.toHaveBeenCalled();
  });
});
