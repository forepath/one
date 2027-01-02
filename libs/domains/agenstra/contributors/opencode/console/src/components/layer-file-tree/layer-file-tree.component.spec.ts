import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { OpencodeLayerFilesService } from '../../services/opencode-layer-files.service';
import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';
import type { LayerFilesTarget } from '../../types/layer-files.types';

import { LayerFileTreeComponent } from './layer-file-tree.component';

/** A small file system, so that the tests can look at the result in place of the calls. */
function createFiles(initial: Record<string, string | null>) {
  const files = new Map(Object.entries(initial));
  const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.');
  const entry = (path: string) => ({
    name: path.split('/').at(-1) ?? path,
    path,
    entryKind: files.get(path) === null ? 'directory' : 'file',
  });

  return {
    files,
    listFiles: jest.fn((target: LayerFilesTarget, path: string) =>
      of({
        path,
        entries: [...files.keys()]
          .filter((file) => target.scope === 'global' && parentOf(file) === path)
          .sort()
          .map(entry),
      }),
    ),
    getFile: jest.fn((_target: LayerFilesTarget, path: string) => of({ path, content: files.get(path) })),
    createFile: jest.fn((_target: LayerFilesTarget, path: string, entryKind: string, content: string) => {
      files.set(path, entryKind === 'directory' ? null : content);

      return of({ path, entryKind });
    }),
    deleteFile: jest.fn((_target: LayerFilesTarget, path: string) => {
      for (const file of files.keys()) if (file === path || file.startsWith(`${path}/`)) files.delete(file);

      return of({ ok: true });
    }),
  };
}

describe('LayerFileTreeComponent', () => {
  let fixture: ComponentFixture<LayerFileTreeComponent>;
  let service: ReturnType<typeof createFiles>;
  let opened: string[];
  const host = (): HTMLElement => fixture.nativeElement;
  const settle = async (): Promise<void> => {
    for (let round = 0; round < 10; round++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }

    fixture.detectChanges();
  };
  const row = (path: string): HTMLElement => host().querySelector<HTMLElement>(`[data-node-id="${path}"]`)!;
  const paths = (): (string | null)[] =>
    Array.from(host().querySelectorAll('[data-node-id]')).map((element) => element.getAttribute('data-node-id'));
  const click = async (path: string, init: MouseEventInit = {}): Promise<void> => {
    row(path).dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
    await settle();
  };
  const key = async (name: string, init: KeyboardEventInit = {}): Promise<void> => {
    host()
      .querySelector('[role="tree"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, ...init }));
    await settle();
  };
  const typeName = async (name: string): Promise<void> => {
    const field = host().querySelector<HTMLInputElement>('[data-testid="fpc-tree-draft"]')!;

    field.value = name;
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
  };
  const openMenu = async (path: string): Promise<string[]> => {
    row(path).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await settle();

    return menuItems().map((item) => item.getAttribute('data-item-id') ?? '');
  };
  const menuItems = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  const choose = async (id: string): Promise<void> => {
    menuItems()
      .find((item) => item.getAttribute('data-item-id') === id)!
      .click();
    await settle();
  };

  beforeEach(async () => {
    service = createFiles({ src: null, 'src/main.ts': 'main', docs: null, 'readme.md': 'read' });
    opened = [];
    TestBed.configureTestingModule({
      providers: [LayerFilesFacade, { provide: OpencodeLayerFilesService, useValue: service }],
    });
    fixture = TestBed.createComponent(LayerFileTreeComponent);
    fixture.componentRef.setInput('scope', 'global');
    fixture.componentInstance.fileSelect.subscribe((path) => opened.push(path));
    await settle();
  });

  afterEach(() => fixture.destroy());

  it('opens directories and files', async () => {
    expect(paths()).toEqual(['docs', 'readme.md', 'src']);

    await click('src');
    expect(paths()).toEqual(['docs', 'readme.md', 'src', 'src/main.ts']);
    expect(opened).toEqual([]);

    await click('src/main.ts');
    expect(opened).toEqual(['src/main.ts']);

    await click('src');
    expect(paths()).toEqual(['docs', 'readme.md', 'src']);
  });

  it('opens the wanted directories at the start', async () => {
    fixture.destroy();
    fixture = TestBed.createComponent(LayerFileTreeComponent);
    fixture.componentRef.setInput('scope', 'global');
    fixture.componentRef.setInput('initialExpandPaths', ['src']);
    fixture.componentRef.setInput('openPath', 'src/main.ts');
    await settle();

    expect(paths()).toContain('src/main.ts');
    expect(row('src/main.ts').classList).toContain('fpc-tree__row--info');
  });

  it('creates a file in a closed directory and opens it', async () => {
    fixture.componentInstance.startCreate('file', 'src');
    await settle();
    await typeName('a/b.ts');
    expect(service.createFile).not.toHaveBeenCalled();

    await typeName('new.ts');
    expect(service.files.get('src/new.ts')).toBe('');
    expect(paths()).toContain('src/new.ts');
    expect(opened).toEqual(['src/new.ts']);
    expect(host().querySelector('[data-testid="fpc-tree-draft"]')).toBeNull();
  });

  it('keeps the name when creating fails', async () => {
    const errors: (string | null)[] = [];

    fixture.componentInstance.treeError.subscribe((error) => errors.push(error));
    service.createFile.mockReturnValueOnce(throwError(() => new Error('Full')) as never);
    fixture.componentInstance.startCreate('directory', '.');
    await settle();
    await typeName('assets');

    expect(errors.at(-1)).toBe('Full');
    expect(host().querySelector<HTMLInputElement>('[data-testid="fpc-tree-draft"]')?.value).toBe('assets');
  });

  it('copies with the keyboard, next to the original under a new name', async () => {
    await click('readme.md');
    await key('c', { ctrlKey: true });
    expect(row('readme.md').classList).toContain('fpc-tree__row--success');

    await key('v', { ctrlKey: true });
    expect(service.files.get('readme (1).md')).toBe('read');
    expect(service.files.has('readme.md')).toBe(true);
  });

  it('moves a directory with its files', async () => {
    await openMenu('src');
    await choose('cut');
    expect(row('src').classList).toContain('fpc-tree__row--warning');

    await openMenu('docs');
    await choose('paste');
    expect([...service.files.keys()].sort()).toEqual(['docs', 'docs/src', 'docs/src/main.ts', 'readme.md']);
  });

  it('offers what fits the entry', async () => {
    expect(await openMenu('docs')).toEqual(['new-file', 'new-directory', 'refresh', 'copy', 'cut', 'delete']);
    await choose('new-file');
    await typeName('guide.md');
    expect(service.files.has('docs/guide.md')).toBe(true);

    expect(await openMenu('readme.md')).toEqual(['new-file', 'new-directory', 'copy', 'cut', 'delete']);
  });

  it('deletes the selection after a question and reports the open file', async () => {
    const removed: string[] = [];

    fixture.componentInstance.openPathRemoved.subscribe((path) => removed.push(path));
    fixture.componentRef.setInput('openPath', 'src/main.ts');
    await click('docs');
    await click('src', { ctrlKey: true });
    await key('Delete');
    expect(fixture.componentInstance.deleteModalOpen()).toBe(true);
    expect(service.files.size).toBe(4);

    void fixture.componentInstance.confirmDelete();
    await settle();
    expect([...service.files.keys()]).toEqual(['readme.md']);
    expect(paths()).toEqual(['readme.md']);
    expect(removed).toEqual(['src/main.ts']);
  });

  it('reads the files of a workspace', async () => {
    fixture.destroy();
    fixture = TestBed.createComponent(LayerFileTreeComponent);
    fixture.componentRef.setInput('scope', 'workspace');
    fixture.componentRef.setInput('clientId', 'client-1');
    await settle();

    expect(service.listFiles).toHaveBeenLastCalledWith({ scope: 'workspace', clientId: 'client-1' }, '.');
    expect(host().textContent).toContain('No files');
  });
});
