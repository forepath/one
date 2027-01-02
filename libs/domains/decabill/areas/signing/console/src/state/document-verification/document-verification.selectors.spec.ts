import { INITIAL_DOCUMENT_VERIFICATION_STATE } from './document-verification.reducer';
import {
  selectDocumentVerificationError,
  selectDocumentVerificationFileName,
  selectDocumentVerificationVerifying,
} from './document-verification.selectors';

describe('selectors of the document verification', () => {
  it('reads the state', () => {
    const state = {
      documentVerification: { ...INITIAL_DOCUMENT_VERIFICATION_STATE, verifying: true, fileName: 'a.pdf', error: 'no' },
    };

    expect(selectDocumentVerificationVerifying(state)).toBe(true);
    expect(selectDocumentVerificationFileName(state)).toBe('a.pdf');
    expect(selectDocumentVerificationError(state)).toBe('no');
  });
});
