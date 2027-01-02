import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { AdminDocumentBuildingBlocksService } from '../../services/admin-document-building-blocks.service';

import { DocumentBuildingBlockCatalogFacade } from './document-building-block-catalog.facade';

describe('DocumentBuildingBlockCatalogFacade', () => {
  const list = jest.fn();
  const get = jest.fn();
  let catalog: DocumentBuildingBlockCatalogFacade;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        DocumentBuildingBlockCatalogFacade,
        { provide: AdminDocumentBuildingBlocksService, useValue: { list, get } },
      ],
    });
    catalog = TestBed.inject(DocumentBuildingBlockCatalogFacade);
  });

  it('offers published blocks and asks for them once', () => {
    const published = { id: 'a', currentVersion: 1, archivedAt: null };

    list.mockReturnValue(
      of({ items: [published, { id: 'b', currentVersion: 0 }, { id: 'c', currentVersion: 2, archivedAt: 'now' }] }),
    );
    catalog.loadPublished();
    catalog.loadPublished();

    expect(catalog.published()).toEqual([published]);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('asks again after a failure', () => {
    list.mockReturnValue(throwError(() => new Error('down')));
    catalog.loadPublished();
    catalog.loadPublished();

    expect(list).toHaveBeenCalledTimes(2);
    expect(catalog.loading()).toBe(false);
  });

  it('keeps the details of a block', () => {
    get.mockReturnValue(of({ id: 'a' }));
    catalog.ensureDetail('a');
    catalog.ensureDetail('a');
    catalog.ensureDetail('');

    expect(catalog.details()).toEqual({ a: { id: 'a' } });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
