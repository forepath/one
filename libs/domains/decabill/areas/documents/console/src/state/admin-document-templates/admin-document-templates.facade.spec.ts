import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import {
  archiveAdminDocumentTemplate,
  createAdminDocumentTemplate,
  loadAdminDocumentTemplate,
  loadAdminDocumentTemplates,
  loadAdminDocumentTemplateVersions,
  publishAdminDocumentTemplate,
  unarchiveAdminDocumentTemplate,
  updateAdminDocumentTemplate,
} from './admin-document-templates.actions';
import { AdminDocumentTemplatesFacade } from './admin-document-templates.facade';
import { initialAdminDocumentTemplatesState } from './admin-document-templates.reducer';

describe('AdminDocumentTemplatesFacade', () => {
  let facade: AdminDocumentTemplatesFacade;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AdminDocumentTemplatesFacade,
        provideMockStore({
          initialState: {
            adminDocumentTemplates: {
              ...initialAdminDocumentTemplatesState,
              search: 'nda',
              page: 3,
              pageSize: 50,
              includeArchived: true,
            },
          },
        }),
      ],
    });
    facade = TestBed.inject(AdminDocumentTemplatesFacade);
    store = TestBed.inject(MockStore);
    jest.spyOn(store, 'dispatch');
  });

  it('loads a page and reloads the current one', () => {
    facade.loadList({ search: 'x', page: 2, pageSize: 25, includeArchived: false });

    expect(store.dispatch).toHaveBeenCalledWith(
      loadAdminDocumentTemplates({ search: 'x', page: 2, pageSize: 25, includeArchived: false }),
    );

    facade.reload();

    expect(store.dispatch).toHaveBeenCalledWith(
      loadAdminDocumentTemplates({ search: 'nda', page: 3, pageSize: 50, includeArchived: true }),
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

    expect(store.dispatch).toHaveBeenCalledWith(loadAdminDocumentTemplate({ id: 'x1' }));
    expect(store.dispatch).toHaveBeenCalledWith(createAdminDocumentTemplate({ dto: { name: 'One' } }));
    expect(store.dispatch).toHaveBeenCalledWith(
      updateAdminDocumentTemplate({ id: 'x1', dto: { name: 'Two' }, version: 'v1' }),
    );
    expect(store.dispatch).toHaveBeenCalledWith(publishAdminDocumentTemplate({ id: 'x1' }));
    expect(store.dispatch).toHaveBeenCalledWith(archiveAdminDocumentTemplate({ id: 'x1' }));
    expect(store.dispatch).toHaveBeenCalledWith(unarchiveAdminDocumentTemplate({ id: 'x1' }));
    expect(store.dispatch).toHaveBeenCalledWith(loadAdminDocumentTemplateVersions({ id: 'x1' }));
  });
});
