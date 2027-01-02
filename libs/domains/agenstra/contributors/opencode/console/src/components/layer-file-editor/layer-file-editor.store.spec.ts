import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';
import type { LayerFilesTarget } from '../../types/layer-files.types';

import { LayerFileEditorStore } from './layer-file-editor.store';

const GLOBAL: LayerFilesTarget = { scope: 'global', clientId: null };
const AUTOSAVE_DELAY_MS = 1500;

describe('LayerFileEditorStore', () => {
  const files = { ensureFile: jest.fn(), findFile: jest.fn(), saveFile: jest.fn() };
  let store: LayerFileEditorStore;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetAllMocks();
    files.findFile.mockReturnValue(of({ path: 'a', content: 'found' }));
    files.saveFile.mockReturnValue(of({}));
    TestBed.configureTestingModule({
      providers: [LayerFileEditorStore, { provide: LayerFilesFacade, useValue: files }],
    });
    store = TestBed.inject(LayerFileEditorStore);
  });

  afterEach(() => jest.useRealTimers());

  it('opens a file with the files next to it', () => {
    files.ensureFile.mockReturnValue(of({ path: 'docs/a.md', entryKind: 'file', content: 'text' }));
    store.start(GLOBAL, ' docs/a.md ');

    expect(files.ensureFile).toHaveBeenCalledWith(GLOBAL, 'docs/a.md');
    expect([store.treeRoot(), store.selectedPath(), store.content(), store.starting()]).toEqual([
      'docs',
      'docs/a.md',
      'text',
      false,
    ]);
  });

  it('opens a directory without a file', () => {
    files.ensureFile.mockReturnValue(of({ path: 'docs', entryKind: 'directory', content: '' }));
    store.start(GLOBAL, 'docs');
    expect([store.treeRoot(), store.selectedPath()]).toEqual(['docs', null]);

    store.start(GLOBAL, './');
    expect([store.treeRoot(), store.starting()]).toEqual(['.', false]);
  });

  it('opens what looks like a file where it could not be created', () => {
    files.ensureFile.mockReturnValue(of(null));
    store.start(GLOBAL, 'docs/a.md');
    expect([store.treeRoot(), store.selectedPath(), store.content()]).toEqual(['docs', 'docs/a.md', 'found']);

    store.start(GLOBAL, 'docs/folder');
    expect([store.treeRoot(), store.selectedPath()]).toEqual(['docs/folder', null]);
  });

  it('saves changes', () => {
    store.open('a');
    store.changeText('new');
    expect(store.dirty()).toBe(true);
    store.save();

    expect(files.saveFile).toHaveBeenCalledWith(GLOBAL, 'a', 'new');
    expect([store.dirty(), store.saving()]).toEqual([false, false]);
  });

  it('keeps the changes when saving fails', () => {
    files.saveFile.mockReturnValue(throwError(() => ({})));
    store.save();
    expect(files.saveFile).not.toHaveBeenCalled();

    store.open('a');
    store.changeText('new');
    store.save();
    expect([store.error(), store.dirty(), store.saving()]).toEqual(['Failed to save file', true, false]);
  });

  it('saves by itself a while after the last change', () => {
    store.open('a');
    store.changeText('before');
    store.autosaveEnabled.set(true);
    TestBed.tick();
    jest.advanceTimersByTime(0);
    expect(files.saveFile).toHaveBeenCalledWith(GLOBAL, 'a', 'before');

    store.changeText('one');
    jest.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1);
    store.changeText('two');
    jest.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    expect(files.saveFile).toHaveBeenCalledTimes(2);
    expect(files.saveFile).toHaveBeenLastCalledWith(GLOBAL, 'a', 'two');
  });

  it('closes a file that was removed', () => {
    store.open('docs/a.md');
    store.closeRemoved('other');
    expect(store.selectedPath()).toBe('docs/a.md');
    store.closeRemoved('docs');
    expect([store.selectedPath(), store.content()]).toEqual([null, '']);
  });
});
