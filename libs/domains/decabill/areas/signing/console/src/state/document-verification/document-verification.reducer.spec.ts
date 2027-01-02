import {
  documentVerificationFailure,
  lookupDocumentId,
  lookupDocumentIdSuccess,
  resetDocumentVerification,
  verifyDocumentFile,
  verifyDocumentFileSuccess,
} from './document-verification.actions';
import { documentVerificationReducer, INITIAL_DOCUMENT_VERIFICATION_STATE } from './document-verification.reducer';

describe('documentVerificationReducer', () => {
  const file = new File([new Uint8Array([1])], 'contract.pdf', { type: 'application/pdf' });
  const fileResult = { verdict: 'authentic' as const, documentId: 'ABC1234', signatures: [] };

  it('a new check replaces the previous result', () => {
    let state = documentVerificationReducer(INITIAL_DOCUMENT_VERIFICATION_STATE, verifyDocumentFile({ file }));

    expect(state.verifying).toBe(true);
    expect(state.fileName).toBe('contract.pdf');
    state = documentVerificationReducer(state, verifyDocumentFileSuccess({ result: fileResult }));
    expect(state.fileResult).toBe(fileResult);

    state = documentVerificationReducer(state, lookupDocumentId({ documentId: 'ABC1234' }));
    expect(state.fileResult).toBeNull();
    state = documentVerificationReducer(state, lookupDocumentIdSuccess({ result: { found: true } }));
    expect(state.lookupResult).toEqual({ found: true });
    state = documentVerificationReducer(state, documentVerificationFailure({ error: 'x' }));
    expect(state.error).toBe('x');
    expect(documentVerificationReducer(state, resetDocumentVerification())).toEqual(
      INITIAL_DOCUMENT_VERIFICATION_STATE,
    );
  });
});
