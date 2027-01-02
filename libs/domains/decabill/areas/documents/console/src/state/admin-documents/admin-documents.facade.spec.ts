import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import {
  addAdminDocumentLink,
  deleteAdminDocument,
  deliverAdminDocument,
  loadAdminDocuments,
  removeAdminDocumentLink,
  replaceAdminDocumentParty,
  resendAdminDocumentInvitation,
  sendAdminDocument,
  updateAdminDocument,
  voidAdminDocument,
} from './admin-documents.actions';
import { AdminDocumentsFacade } from './admin-documents.facade';
import { initialAdminDocumentsState } from './admin-documents.reducer';

describe('AdminDocumentsFacade', () => {
  let facade: AdminDocumentsFacade;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AdminDocumentsFacade,
        provideMockStore({
          initialState: {
            adminDocuments: { ...initialAdminDocumentsState, search: 'nda', page: 2, pageSize: 50, status: 'draft' },
          },
        }),
      ],
    });
    facade = TestBed.inject(AdminDocumentsFacade);
    store = TestBed.inject(MockStore);
    jest.spyOn(store, 'dispatch');
  });

  it('keeps action failures apart from load failures', (done) => {
    store.setState({ adminDocuments: { ...initialAdminDocumentsState, error: null, mutationError: 'Send failed' } });
    facade.getMutationError$().subscribe((error) => {
      expect(error).toBe('Send failed');
      done();
    });
  });

  it('loads and reloads the list', () => {
    facade.loadList({ page: 1, status: null });
    expect(store.dispatch).toHaveBeenCalledWith(
      loadAdminDocuments({ search: undefined, page: 1, pageSize: undefined, status: null }),
    );

    facade.reload();
    expect(store.dispatch).toHaveBeenCalledWith(
      loadAdminDocuments({ search: 'nda', page: 2, pageSize: 50, status: 'draft' }),
    );
  });

  it('dispatches the document actions', () => {
    facade.update('d1', { title: 'T' }, 'v1');
    facade.send('d1');
    facade.void('d1', 'R');
    facade.replaceParty('d1', 'p1', { kind: 'external' });
    facade.resend('d1', 'p1');
    facade.addLink('d1', { linkType: 'offer', targetId: 'o1' });
    facade.removeLink('d1', 'l1');
    facade.deliver('d1', 'email');
    facade.delete('d1');

    expect(store.dispatch).toHaveBeenCalledWith(updateAdminDocument({ id: 'd1', dto: { title: 'T' }, version: 'v1' }));
    expect(store.dispatch).toHaveBeenCalledWith(sendAdminDocument({ id: 'd1' }));
    expect(store.dispatch).toHaveBeenCalledWith(voidAdminDocument({ id: 'd1', reason: 'R' }));
    expect(store.dispatch).toHaveBeenCalledWith(
      replaceAdminDocumentParty({ id: 'd1', partyId: 'p1', dto: { kind: 'external' } }),
    );
    expect(store.dispatch).toHaveBeenCalledWith(resendAdminDocumentInvitation({ id: 'd1', partyId: 'p1' }));
    expect(store.dispatch).toHaveBeenCalledWith(
      addAdminDocumentLink({ id: 'd1', link: { linkType: 'offer', targetId: 'o1' } }),
    );
    expect(store.dispatch).toHaveBeenCalledWith(removeAdminDocumentLink({ id: 'd1', linkId: 'l1' }));
    expect(store.dispatch).toHaveBeenCalledWith(deliverAdminDocument({ id: 'd1', channel: 'email' }));
    expect(store.dispatch).toHaveBeenCalledWith(deleteAdminDocument({ id: 'd1' }));
  });
});
