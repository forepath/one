import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { lookupDocumentId, resetDocumentVerification, verifyDocumentFile } from './document-verification.actions';
import { DocumentVerificationFacade } from './document-verification.facade';
import { INITIAL_DOCUMENT_VERIFICATION_STATE } from './document-verification.reducer';

describe('DocumentVerificationFacade', () => {
  it('shows the state and turns every call into its action', () => {
    const file = new File([], 'a.pdf');

    TestBed.configureTestingModule({
      providers: [
        DocumentVerificationFacade,
        provideMockStore({
          initialState: { documentVerification: { ...INITIAL_DOCUMENT_VERIFICATION_STATE, fileName: 'a.pdf' } },
        }),
      ],
    });
    const facade = TestBed.inject(DocumentVerificationFacade);
    const dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');

    expect(facade.fileName()).toBe('a.pdf');
    facade.verifyFile(file);
    facade.lookup('ABC1234');
    facade.reset();
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      verifyDocumentFile({ file }),
      lookupDocumentId({ documentId: 'ABC1234' }),
      resetDocumentVerification(),
    ]);
  });
});
