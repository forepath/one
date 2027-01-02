import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import {
  archiveAdminDocumentBlock,
  createAdminDocumentBlock,
  loadAdminDocumentBlock,
  loadAdminDocumentBlocks,
  loadAdminDocumentBlockVersions,
  publishAdminDocumentBlock,
  unarchiveAdminDocumentBlock,
  updateAdminDocumentBlock,
} from './admin-document-blocks.actions';
import { AdminDocumentBlocksFacade } from './admin-document-blocks.facade';
import { initialAdminDocumentBlocksState } from './admin-document-blocks.reducer';

describe('AdminDocumentBlocksFacade', () => {
  let facade: AdminDocumentBlocksFacade;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AdminDocumentBlocksFacade,
        provideMockStore({
          initialState: {
            adminDocumentBlocks: {
              ...initialAdminDocumentBlocksState,
              search: 'nda',
              page: 3,
              pageSize: 50,
              includeArchived: true,
            },
          },
        }),
      ],
    });
    facade = TestBed.inject(AdminDocumentBlocksFacade);
    store = TestBed.inject(MockStore);
    jest.spyOn(store, 'dispatch');
  });

  it('loads a page and reloads the current one', () => {
    facade.loadList({ search: 'x', page: 2, pageSize: 25, includeArchived: false });

    expect(store.dispatch).toHaveBeenCalledWith(
      loadAdminDocumentBlocks({ search: 'x', page: 2, pageSize: 25, includeArchived: false }),
    );

    facade.reload();

    expect(store.dispatch).toHaveBeenCalledWith(
      loadAdminDocumentBlocks({ search: 'nda', page: 3, pageSize: 50, includeArchived: true }),
    );
  });

  it('dispatches the editor actions', () => {
    facade.load('x1');
    facade.create({ name: 'One' });
    facade.update('x1', { name: 'Two' }, 'v1');
    facade.publish('x1');
    facade.archive('x1');
    facade.unarchive('x1');
    facade.loadVersions('x1');

    expect(store.dispatch).toHaveBeenCalledWith(loadAdminDocumentBlock({ id: 'x1' }));
    expect(store.dispatch).toHaveBeenCalledWith(createAdminDocumentBlock({ dto: { name: 'One' } }));
    expect(store.dispatch).toHaveBeenCalledWith(
      updateAdminDocumentBlock({ id: 'x1', dto: { name: 'Two' }, version: 'v1' }),
    );
    expect(store.dispatch).toHaveBeenCalledWith(publishAdminDocumentBlock({ id: 'x1' }));
    expect(store.dispatch).toHaveBeenCalledWith(archiveAdminDocumentBlock({ id: 'x1' }));
    expect(store.dispatch).toHaveBeenCalledWith(unarchiveAdminDocumentBlock({ id: 'x1' }));
    expect(store.dispatch).toHaveBeenCalledWith(loadAdminDocumentBlockVersions({ id: 'x1' }));
  });
});
