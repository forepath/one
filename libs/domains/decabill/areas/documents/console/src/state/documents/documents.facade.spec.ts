import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom } from 'rxjs';

import { clearDocumentDetail, loadDocumentDetail, loadDocuments, loadDocumentsToSign } from './documents.actions';
import { DocumentsFacade } from './documents.facade';
import { initialDocumentsState } from './documents.reducer';

describe('DocumentsFacade', () => {
  let facade: DocumentsFacade;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        DocumentsFacade,
        provideMockStore({ initialState: { documents: { ...initialDocumentsState, total: 3, error: 'Failed' } } }),
      ],
    });
    facade = TestBed.inject(DocumentsFacade);
    store = TestBed.inject(MockStore);
    jest.spyOn(store, 'dispatch');
  });

  it('reads the state', async () => {
    await expect(firstValueFrom(facade.total$)).resolves.toBe(3);
    await expect(firstValueFrom(facade.error$)).resolves.toBe('Failed');
    await expect(firstValueFrom(facade.detail$)).resolves.toBeNull();
  });

  it('loads lists and one document', () => {
    facade.loadToSign();
    facade.load({ limit: 10 });
    facade.loadDetail('d1');
    facade.clearDetail();
    expect((store.dispatch as jest.Mock).mock.calls.map(([action]) => action)).toEqual([
      loadDocumentsToSign(),
      loadDocuments({ params: { limit: 10 } }),
      loadDocumentDetail({ id: 'd1' }),
      clearDocumentDetail(),
    ]);
  });
});
