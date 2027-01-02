import { TestBed } from '@angular/core/testing';
import { type TemplateDefinition } from '@decabill/documents-api';
import { of } from 'rxjs';

import { AdminDocumentBuildingBlocksService } from '../../services/admin-document-building-blocks.service';
import { AdminDocumentSourcesService } from '../../services/admin-document-sources.service';
import { DocumentBuildingBlockCatalogFacade } from '../../state/document-building-block-catalog/document-building-block-catalog.facade';
import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';

import { DocumentDefinitionEditorComponent } from './document-definition-editor.component';

jest.mock('@milkdown/crepe', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.crepe);
jest.mock('@milkdown/kit/core', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.core);
jest.mock('@milkdown/kit/prose/state', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.state);
jest.mock('@milkdown/kit/prose/view', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.view);
jest.mock('@milkdown/kit/utils', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.utils);
jest.mock('@milkdown/plugin-listener', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.listener);

describe('DocumentDefinitionEditorComponent', () => {
  const definition: TemplateDefinition = {
    languages: ['en', 'de'],
    title: { en: 'Agreement', de: 'Vertrag' },
    roles: [
      { key: 'client', label: { en: 'Client', de: 'Kunde' } },
      { key: 'provider', label: { en: 'Provider', de: 'Anbieter' } },
    ],
    blocks: [
      { id: 't1', type: 'text', markdown: { en: 'Hello', de: 'Hallo' } },
      { id: 's1', type: 'signature', roles: ['client'] },
      { id: 'pb', type: 'page_break' },
      { id: 'bb', type: 'building_block', buildingBlockId: 'blk1', roleMap: { a: 'provider' } },
    ],
  };
  const blockDetail = {
    id: 'blk1',
    locked: false,
    currentVersion: 1,
    archivedAt: null,
    publishedContent: {
      languages: ['en', 'de'],
      title: { en: 'NDA', de: 'NDA' },
      markdown: { en: 'By [[signature:a:s]]', de: 'Von [[signature:a:s]]' },
      roles: [{ key: 'a', label: { en: 'A' } }],
    },
  };

  function create() {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AdminDocumentBuildingBlocksService,
          useValue: {
            list: jest.fn(() => of({ items: [blockDetail], total: 1 })),
            get: jest.fn(() => of(blockDetail)),
          },
        },
        {
          provide: AdminDocumentSourcesService,
          useValue: { upload: jest.fn(), download: jest.fn(() => of(new ArrayBuffer(1))) },
        },
        { provide: PdfPagesFacade, useValue: { open: jest.fn(() => new Promise(() => undefined)) } },
      ],
    });

    const fixture = TestBed.createComponent(DocumentDefinitionEditorComponent);
    const emitted: TemplateDefinition[] = [];

    fixture.componentRef.setInput('definition', definition);
    fixture.componentRef.setInput('language', 'de');
    fixture.componentInstance.definitionChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();

    return { fixture, emitted, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('renders roles and one row per block with the role labels of the language', () => {
    const { element, component } = create();

    expect(element.querySelectorAll('[data-testid="doc-role-row"]')).toHaveLength(2);
    expect(element.querySelectorAll('[data-testid="doc-block"]')).toHaveLength(4);
    expect(component.roleOptions()).toEqual([
      { key: 'client', label: 'Kunde' },
      { key: 'provider', label: 'Anbieter' },
    ]);
  });

  it('adds a block from the "Add block" dialog with values for every language', () => {
    jest.useFakeTimers();

    const { fixture, element, component, emitted } = create();
    const blocksEditor = element.querySelector('[data-testid="doc-blocks-editor"]') as HTMLElement;

    blocksEditor.querySelector<HTMLButtonElement>('[data-testid="fpc-list-editor-add"]')?.click();
    fixture.detectChanges();
    expect(component.addOpen()).toBe(true);
    expect(component.addType()).toBe('text');

    component.selectAddType('contract_parties');
    component.confirmAdd();
    jest.runOnlyPendingTimers();

    expect(emitted[0].blocks[4]).toEqual(
      expect.objectContaining({ type: 'contract_parties', title: { en: '', de: '' }, entries: [] }),
    );
    expect(component.addOpen()).toBe(false);
    jest.useRealTimers();
  });

  it('requires a published block when adding a building block', () => {
    const { component, emitted } = create();

    component.openAdd();
    component.selectAddType('building_block');
    expect(component.addValid()).toBe(false);
    component.confirmAdd();
    expect(emitted).toEqual([]);

    component.addBuildingBlockId.set('bb1');
    component.confirmAdd();
    expect(emitted[0].blocks.at(-1)).toEqual(
      expect.objectContaining({ type: 'building_block', buildingBlockId: 'bb1', roleMap: {} }),
    );
  });

  it('edits the text of the active language only', () => {
    const { component, emitted } = create();

    component.setMarkdown(0, 'Neu');

    expect(emitted[0].blocks[0]).toEqual({ id: 't1', type: 'text', markdown: { en: 'Hello', de: 'Neu' } });
  });

  it('moves, removes and sets signature roles', () => {
    const { component, emitted } = create();

    component.moveBlock({ from: 0, to: 1 });
    expect(emitted[0].blocks.map((block) => block.id)).toEqual(['s1', 't1', 'pb', 'bb']);

    component.removeBlock(2);
    expect(emitted[1].blocks.map((block) => block.id)).toEqual(['t1', 's1', 'bb']);

    component.setSignatureRoles(1, ['client', 'provider']);
    expect(emitted[2].blocks[1]).toEqual({ id: 's1', type: 'signature', roles: ['client', 'provider'] });
  });

  it('detaches an editable building block into a text block with mapped fields', () => {
    const { fixture, component, emitted } = create();

    fixture.debugElement.injector.get(DocumentBuildingBlockCatalogFacade).ensureDetail('blk1');
    component.detachBlock(3);

    const detached = emitted[0].blocks[3] as { id: string; type: string; markdown: Record<string, string> };

    expect(detached.type).toBe('text');
    expect(detached.markdown['de']).toBe(`Von [[signature:provider:${detached.id}_s]]`);
    expect(detached.markdown['en']).toBe(`By [[signature:provider:${detached.id}_s]]`);
  });
});
