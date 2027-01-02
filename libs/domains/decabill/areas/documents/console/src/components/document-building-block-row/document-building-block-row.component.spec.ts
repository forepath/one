import { TestBed } from '@angular/core/testing';
import { type TemplateBlock } from '@decabill/documents-api';
import { of } from 'rxjs';

import { AdminDocumentBuildingBlocksService } from '../../services/admin-document-building-blocks.service';
import { DocumentBuildingBlockCatalogFacade } from '../../state/document-building-block-catalog/document-building-block-catalog.facade';

import { DocumentBuildingBlockRowComponent } from './document-building-block-row.component';

describe('DocumentBuildingBlockRowComponent', () => {
  const nda = {
    id: 'blk1',
    number: 'BLK-00001',
    name: 'NDA clause',
    locked: true,
    currentVersion: 2,
    archivedAt: null,
    publishedContent: {
      languages: ['en'],
      title: { en: 'Confidentiality' },
      markdown: { en: 'Signed [[signature:a:s1]]' },
      roles: [{ key: 'a', label: { en: 'Disclosing party' } }],
    },
  };
  let service: { list: jest.Mock; get: jest.Mock };

  function create(block: Extract<TemplateBlock, { type: 'building_block' }>, language = 'en') {
    service = {
      list: jest.fn(() =>
        of({
          items: [nda, { ...nda, id: 'draft', currentVersion: 0 }, { ...nda, id: 'old', archivedAt: 'x' }],
          total: 3,
        }),
      ),
      get: jest.fn(() => of(nda)),
    };
    TestBed.configureTestingModule({
      providers: [
        DocumentBuildingBlockCatalogFacade,
        { provide: AdminDocumentBuildingBlocksService, useValue: service },
      ],
    });

    const fixture = TestBed.createComponent(DocumentBuildingBlockRowComponent);
    const emitted: TemplateBlock[] = [];

    fixture.componentRef.setInput('block', block);
    fixture.componentRef.setInput('language', language);
    fixture.componentRef.setInput('roles', [{ key: 'client', label: 'Client' }]);
    fixture.componentInstance.blockChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();

    return { fixture, emitted, element: fixture.nativeElement as HTMLElement };
  }

  it('offers only published, active blocks', () => {
    const { fixture } = create({ id: 'b', type: 'building_block', buildingBlockId: '', roleMap: {} });

    expect(fixture.componentInstance.options().map((option) => option.id)).toEqual(['blk1']);
    expect(service.get).not.toHaveBeenCalled();
  });

  it('maps the role placeholders of the chosen block and shows the locked hint', () => {
    const { fixture, emitted, element } = create({
      id: 'b',
      type: 'building_block',
      buildingBlockId: 'blk1',
      roleMap: {},
    });

    fixture.detectChanges();
    expect(service.get).toHaveBeenCalledWith('blk1');
    expect(element.querySelector('[data-testid="doc-building-block-role-map"]')).not.toBeNull();
    expect(element.textContent).toContain('Confidentiality');
    expect(element.querySelector('[data-testid="doc-building-block-detach"]')).toBeNull();

    fixture.componentInstance.mapRole('a', 'client');
    expect(emitted[0]).toEqual(expect.objectContaining({ roleMap: { a: 'client' } }));

    fixture.componentInstance.selectBlock('other');
    expect(emitted[1]).toEqual(expect.objectContaining({ buildingBlockId: 'other', roleMap: {} }));
  });

  it('warns when the block has no text in the language', () => {
    const { fixture, element } = create(
      { id: 'b', type: 'building_block', buildingBlockId: 'blk1', roleMap: {} },
      'de',
    );

    fixture.detectChanges();
    expect(element.querySelector('[data-testid="doc-building-block-missing-language"]')).not.toBeNull();
  });
});
