import { TestBed } from '@angular/core/testing';

import { FileExplorerFacade } from '../../state/file-explorer/file-explorer.facade';
import { createTestFacade } from '../../testing/file-explorer-facade.testing';
import { createTestFile, createTestFolder } from '../../testing/file-explorer.testing';

import { FileTreeComponent } from './file-tree.component';

describe('FileTreeComponent', () => {
  const folder = createTestFolder('customer');
  const file = createTestFile('customer/a.pdf', {
    shas: { short: 'abcdef1', long: 'abcdef1' },
    signature: { status: 'signed' },
  });
  const nodes = [
    { entry: folder, depth: 0, isExpanded: true },
    { entry: file, depth: 1, isExpanded: false },
  ];
  const create = () => {
    const facade = createTestFacade();

    TestBed.configureTestingModule({ providers: [{ provide: FileExplorerFacade, useValue: facade }] });
    const fixture = TestBed.createComponent(FileTreeComponent);
    const element = fixture.nativeElement as HTMLElement;
    const listRows = (): HTMLElement[] => Array.from(element.querySelectorAll<HTMLElement>('.file-tree-row'));
    const listSelected = (): string[] =>
      Array.from(element.querySelectorAll('[aria-selected="true"] .file-tree-name')).map(
        (row) => row.textContent ?? '',
      );

    return { facade, fixture, element, listRows, listSelected };
  };

  it('shows that it loads, that there is nothing, and what went wrong', () => {
    const { facade, fixture, element } = create();

    facade.loadingPath.set('');
    fixture.detectChanges();
    expect(element.querySelector('fpc-spinner')).not.toBeNull();

    facade.loadingPath.set(null);
    facade.error.set('offline');
    fixture.detectChanges();
    expect(element.querySelector('fpc-spinner')).toBeNull();
    expect(element.textContent).toContain('No files');
    expect(element.textContent).toContain('offline');
  });

  it('shows folders and files with document id and signature', () => {
    const { facade, fixture, element, listRows } = create();

    facade.nodes.set(nodes);
    fixture.detectChanges();
    expect(listRows()).toHaveLength(2);
    expect(element.querySelector('[aria-expanded="true"]')?.textContent).toContain('customer');
    expect(element.textContent).toContain('abcdef1');
    expect(element.querySelector('.bi-lock-fill')).not.toBeNull();
  });

  it('opens folders and only selects files', () => {
    const { facade, fixture, listRows, listSelected } = create();

    facade.nodes.set(nodes);
    fixture.detectChanges();
    listRows()[0].click();
    listRows()[1].click();
    fixture.detectChanges();
    expect(facade.toggleFolder.mock.calls).toEqual([['customer']]);
    expect(listSelected()).toEqual(['a.pdf']);
  });

  it('downloads without opening the folder', () => {
    const { facade, fixture, listRows } = create();

    facade.nodes.set(nodes);
    fixture.detectChanges();
    listRows()[0].querySelector('button')?.click();
    expect(facade.download).toHaveBeenCalledWith(folder);
    expect(facade.toggleFolder).not.toHaveBeenCalled();
  });

  it('keeps the selection when the folders load again, but not in another tenant', () => {
    const { facade, fixture, listRows, listSelected } = create();

    facade.nodes.set(nodes);
    fixture.detectChanges();
    const row = listRows()[1];

    row.click();
    facade.nodes.set(nodes.map((node) => ({ ...node, entry: { ...node.entry } })));
    fixture.detectChanges();
    expect(listSelected()).toEqual(['a.pdf']);
    expect(listRows()[1]).toBe(row);

    facade.viewTenantId.set('other');
    fixture.detectChanges();
    expect(listSelected()).toEqual([]);
  });
});
