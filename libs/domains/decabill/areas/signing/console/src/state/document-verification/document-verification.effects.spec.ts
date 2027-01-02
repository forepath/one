import { firstValueFrom, of, throwError } from 'rxjs';

import type { DocumentVerificationService } from '../../services/document-verification.service';

import {
  documentVerificationFailure,
  lookupDocumentId,
  verifyDocumentFile,
  verifyDocumentFileSuccess,
} from './document-verification.actions';
import { lookupDocumentId$, verifyDocumentFile$ } from './document-verification.effects';

describe('effects of the document verification', () => {
  const file = new File([new Uint8Array([1])], 'contract.pdf', { type: 'application/pdf' });
  const fileResult = { verdict: 'authentic' as const, documentId: 'ABC1234', signatures: [] };

  it('answers with the result or with what the server says', async () => {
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
