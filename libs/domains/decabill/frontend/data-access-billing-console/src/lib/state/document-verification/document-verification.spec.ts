import { firstValueFrom, of, throwError } from 'rxjs';

import type { DocumentVerificationService } from '../../services/document-verification.service';

import {
  documentVerificationFailure,
  lookupDocumentId,
  lookupDocumentIdSuccess,
  resetDocumentVerification,
  verifyDocumentFile,
  verifyDocumentFileSuccess,
} from './document-verification.actions';
import { lookupDocumentId$, verifyDocumentFile$ } from './document-verification.effects';
import { documentVerificationReducer, initialDocumentVerificationState } from './document-verification.reducer';

describe('documentVerification slice', () => {
  const file = new File([new Uint8Array([1])], 'contract.pdf', { type: 'application/pdf' });
  const fileResult = { verdict: 'authentic' as const, documentId: 'ABC1234', signatures: [] };

  it('reducer: a new check replaces the previous result', () => {
    let state = documentVerificationReducer(initialDocumentVerificationState, verifyDocumentFile({ file }));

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
    expect(documentVerificationReducer(state, resetDocumentVerification())).toEqual(initialDocumentVerificationState);
  });

  it('effects call the service', async () => {
    const service = {
      verifyFile: jest.fn(),
      lookupDocumentId: jest.fn(),
    } as unknown as jest.Mocked<DocumentVerificationService>;

    service.verifyFile.mockReturnValue(of(fileResult));
    expect(await firstValueFrom(verifyDocumentFile$(of(verifyDocumentFile({ file })), service))).toEqual(
      verifyDocumentFileSuccess({ result: fileResult }),
    );

    service.lookupDocumentId.mockReturnValue(throwError(() => ({ error: { message: 'Too many requests' } })));
    expect(await firstValueFrom(lookupDocumentId$(of(lookupDocumentId({ documentId: 'ABC1234' })), service))).toEqual(
      documentVerificationFailure({ error: 'Too many requests' }),
    );
  });
});
