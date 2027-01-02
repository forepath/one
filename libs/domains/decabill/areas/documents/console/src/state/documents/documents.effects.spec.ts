import { firstValueFrom, of, throwError, toArray } from 'rxjs';

import type { DocumentsService } from '../../services/documents.service';
import { documentSigningActionSuccess } from '../document-signing/document-signing.actions';

import {
  loadDocumentDetail,
  loadDocumentDetailFailure,
  loadDocuments,
  loadDocumentsSuccess,
  loadDocumentsToSign,
  loadDocumentsToSignSuccess,
} from './documents.actions';
import {
  loadDocumentDetail$,
  loadDocuments$,
  loadDocumentsToSign$,
  reloadDocumentsAfterSigning$,
} from './documents.effects';

const page = { items: [], total: 0, limit: 20, offset: 0 };

describe('documents effects', () => {
  let service: jest.Mocked<DocumentsService>;

  beforeEach(() => {
    service = { list: jest.fn(), get: jest.fn(), downloadContent: jest.fn(), downloadFinal: jest.fn() } as never;
  });

  it('loads the documents in progress for the to-sign list', async () => {
    service.list.mockReturnValue(of(page));
    expect(await firstValueFrom(loadDocumentsToSign$(of(loadDocumentsToSign()), service))).toEqual(
      loadDocumentsToSignSuccess({ page }),
    );
    expect(service.list).toHaveBeenCalledWith({ status: 'in_progress', limit: 100, offset: 0 });
  });

  it('loads pages and the detail', async () => {
    service.list.mockReturnValue(of(page));
    expect(await firstValueFrom(loadDocuments$(of(loadDocuments({ params: { limit: 20 } })), service))).toEqual(
      loadDocumentsSuccess({ page }),
    );

    service.get.mockReturnValue(throwError(() => ({ error: { message: 'Not found' } })));
    expect(await firstValueFrom(loadDocumentDetail$(of(loadDocumentDetail({ id: 'd1' })), service))).toEqual(
      loadDocumentDetailFailure({ error: 'Not found' }),
    );
  });

  it('reloads the detail and the to-sign list after a customer signed', async () => {
    const result = {
      documentId: 'd1',
      partyId: 'p1',
      partyStatus: 'signed' as const,
      documentStatus: 'completed' as const,
    };
    const actions = await firstValueFrom(
      reloadDocumentsAfterSigning$(
        of(
          documentSigningActionSuccess({ target: { kind: 'customer', documentId: 'd1' }, outcome: 'signed', result }),
          documentSigningActionSuccess({ target: { kind: 'public', token: 't' }, outcome: 'signed', result }),
        ),
      ).pipe(toArray()),
    );

    expect(actions).toEqual([loadDocumentDetail({ id: 'd1' }), loadDocumentsToSign()]);
  });
});
