import { HttpErrorResponse } from '@angular/common/http';
import type { DocumentSigningSession } from '@decabill/documents-api';
import { firstValueFrom, of, throwError, toArray } from 'rxjs';

import type { DocumentSigningService } from '../../services/document-signing.service';

import {
  confirmDocumentSigning,
  confirmDocumentSigningFailure,
  confirmDocumentSigningSuccess,
  declineDocument,
  documentSigningActionFailure,
  documentSigningActionSuccess,
  loadDocumentSigningSession,
  loadDocumentSigningSessionFailure,
  loadDocumentSigningSessionSuccess,
  openDocumentSigning,
  requestDocumentSigningCode,
  requestDocumentSigningCodeSuccess,
  signDocument,
  uploadPaperSignature,
} from './document-signing.actions';
import {
  confirmDocumentSigning$,
  declineDocument$,
  loadDocumentSigningSession$,
  openDocumentSigning$,
  reloadDocumentSigningAfterAction$,
  requestDocumentSigningCode$,
  signDocument$,
  uploadPaperSignature$,
} from './document-signing.effects';

const target = { kind: 'employee', documentId: 'd1' } as const;
const result = {
  documentId: 'd1',
  partyId: 'p1',
  partyStatus: 'signed' as const,
  documentStatus: 'in_progress' as const,
};

function serviceMock(): jest.Mocked<DocumentSigningService> {
  return {
    getSession: jest.fn(),
    getContent: jest.fn(),
    requestCode: jest.fn(),
    confirm: jest.fn(),
    sign: jest.fn(),
    decline: jest.fn(),
    paper: jest.fn(),
    paperForParty: jest.fn(),
  } as never;
}

describe('documentSigning effects', () => {
  it('opening loads the session', async () => {
    expect(await firstValueFrom(openDocumentSigning$(of(openDocumentSigning({ target }))))).toEqual(
      loadDocumentSigningSession({ target }),
    );
  });

  it('loads the session or reports the failure with its status', async () => {
    const service = serviceMock();

    service.getSession.mockReturnValue(of({ documentId: 'd1' } as unknown as DocumentSigningSession));
    expect(
      await firstValueFrom(loadDocumentSigningSession$(of(loadDocumentSigningSession({ target })), service)),
    ).toEqual(loadDocumentSigningSessionSuccess({ session: { documentId: 'd1' } as never }));

    service.getSession.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { message: 'This signing link is invalid' } })),
    );
    expect(
      await firstValueFrom(loadDocumentSigningSession$(of(loadDocumentSigningSession({ target })), service)),
    ).toEqual(loadDocumentSigningSessionFailure({ error: 'This signing link is invalid', status: 404 }));
  });

  it('requests codes', async () => {
    const service = serviceMock();

    service.requestCode.mockReturnValue(of({ message: 'sent' }));
    expect(
      await firstValueFrom(requestDocumentSigningCode$(of(requestDocumentSigningCode({ target })), service)),
    ).toEqual(requestDocumentSigningCodeSuccess({ response: { message: 'sent' } }));
  });

  it('confirms and reads the step-up second-factor challenge', async () => {
    const service = serviceMock();
    const confirmation = { confirmationToken: 'tok', expiresAt: 'x', method: 'step_up' as const };

    service.confirm.mockReturnValue(of(confirmation));
    expect(
      await firstValueFrom(
        confirmDocumentSigning$(of(confirmDocumentSigning({ target, dto: { currentPassword: 'pw' } })), service),
      ),
    ).toEqual(confirmDocumentSigningSuccess({ confirmation }));

    service.confirm.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            error: { code: 'STEP_UP_2FA_REQUIRED', method: 'email', methods: ['email'], message: 'Code required' },
          }),
      ),
    );
    const failure = await firstValueFrom(
      confirmDocumentSigning$(of(confirmDocumentSigning({ target, dto: { currentPassword: 'pw' } })), service),
    );

    expect(failure).toEqual(
      confirmDocumentSigningFailure({
        error: 'Code required',
        secondFactorChallenge: { code: 'STEP_UP_2FA_REQUIRED', method: 'email', methods: ['email'], webauthn: null },
      }),
    );
  });

  it('signs, declines and uploads paper (own or on behalf of a party)', async () => {
    const service = serviceMock();
    const scan = new File([new Uint8Array([1])], 's.pdf', { type: 'application/pdf' });
    const payload = { scan, signatureImage: 'data:image/png;base64,AA==', timeZone: 'UTC' };

    service.sign.mockReturnValue(of(result));
    expect(
      await firstValueFrom(
        signDocument$(
          of(signDocument({ target, dto: { confirmationToken: 't', timeZone: 'UTC', consent: true } })),
          service,
        ),
      ),
    ).toEqual(documentSigningActionSuccess({ target, outcome: 'signed', result }));

    service.decline.mockReturnValue(throwError(() => ({ error: { message: ['reason must not be empty'] } })));
    expect(
      await firstValueFrom(declineDocument$(of(declineDocument({ target, dto: { reason: '' } })), service)),
    ).toEqual(documentSigningActionFailure({ error: 'reason must not be empty' }));

    service.paper.mockReturnValue(of(result));
    service.paperForParty.mockReturnValue(of(result));
    await firstValueFrom(uploadPaperSignature$(of(uploadPaperSignature({ target, payload })), service));
    expect(service.paper).toHaveBeenCalledWith(target, payload);
    await firstValueFrom(uploadPaperSignature$(of(uploadPaperSignature({ target, payload, partyId: 'p9' })), service));
    expect(service.paperForParty).toHaveBeenCalledWith('d1', 'p9', payload);
  });

  it('reloads account sessions after an action (not public links)', async () => {
    const publicTarget = { kind: 'public', token: 't' } as const;
    const actions = await firstValueFrom(
      reloadDocumentSigningAfterAction$(
        of(
          documentSigningActionSuccess({ target, outcome: 'signed', result }),
          documentSigningActionSuccess({ target: publicTarget, outcome: 'signed', result }),
        ),
      ).pipe(toArray()),
    );

    expect(actions).toEqual([loadDocumentSigningSession({ target })]);
  });

  it('ignores a short interruption in quiet reloads, but not that the document is gone', async () => {
    const service = serviceMock();
    const reload = () =>
      firstValueFrom(
        loadDocumentSigningSession$(of(loadDocumentSigningSession({ target, quiet: true })), service).pipe(toArray()),
      );

    service.getSession.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    await expect(reload()).resolves.toEqual([]);

    service.getSession.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await expect(reload()).resolves.toEqual([expect.objectContaining({ status: 404 })]);
  });
});
