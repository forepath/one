import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import {
  readSecondFactorChallenge,
  STEP_UP_2FA_INVALID_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
} from '@forepath/identity/frontend';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { EMPTY, catchError, exhaustMap, filter, map, of, switchMap } from 'rxjs';

import { DocumentSigningService } from '../../services/document-signing.service';
import { documentSigningErrorMessage } from '../../utils/request-errors.utils';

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
  requestDocumentSigningCodeFailure,
  requestDocumentSigningCodeSuccess,
  signDocument,
  uploadPaperSignature,
} from './document-signing.actions';

/** The document is gone, or no longer for this person. */
const SESSION_GONE: readonly number[] = [403, 404, 410];
const STEP_UP_SECOND_FACTOR_CODES = [STEP_UP_2FA_REQUIRED_CODE, STEP_UP_2FA_INVALID_CODE] as const;

export const openDocumentSigning$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(openDocumentSigning),
      map(({ target }) => loadDocumentSigningSession({ target })),
    );
  },
  { functional: true },
);

export const loadDocumentSigningSession$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentSigningService)) => {
    return actions$.pipe(
      ofType(loadDocumentSigningSession),
      switchMap(({ target, quiet }) =>
        service.getSession(target).pipe(
          map((session) => loadDocumentSigningSessionSuccess({ session })),
          catchError((error: unknown) => {
            const status = error instanceof HttpErrorResponse ? error.status : null;

            // A short interruption must not replace what somebody is filling in
            return quiet && !SESSION_GONE.includes(status ?? 0)
              ? EMPTY
              : of(loadDocumentSigningSessionFailure({ error: documentSigningErrorMessage(error), status }));
          }),
        ),
      ),
    );
  },
  { functional: true },
);

export const requestDocumentSigningCode$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentSigningService)) => {
    return actions$.pipe(
      ofType(requestDocumentSigningCode),
      exhaustMap(({ target }) =>
        service.requestCode(target).pipe(
          map((response) => requestDocumentSigningCodeSuccess({ response })),
          catchError((error: unknown) =>
            of(requestDocumentSigningCodeFailure({ error: documentSigningErrorMessage(error) })),
          ),
        ),
      ),
    );
  },
  { functional: true },
);

export const confirmDocumentSigning$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentSigningService)) => {
    return actions$.pipe(
      ofType(confirmDocumentSigning),
      exhaustMap(({ target, dto }) =>
        service.confirm(target, dto).pipe(
          map((confirmation) => confirmDocumentSigningSuccess({ confirmation })),
          catchError((error: unknown) =>
            of(
              confirmDocumentSigningFailure({
                error: documentSigningErrorMessage(error),
                secondFactorChallenge: readSecondFactorChallenge(error, STEP_UP_SECOND_FACTOR_CODES),
              }),
            ),
          ),
        ),
      ),
    );
  },
  { functional: true },
);

export const signDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentSigningService)) => {
    return actions$.pipe(
      ofType(signDocument),
      exhaustMap(({ target, dto }) =>
        service.sign(target, dto).pipe(
          map((result) => documentSigningActionSuccess({ target, outcome: 'signed', result })),
          catchError((error: unknown) =>
            of(documentSigningActionFailure({ error: documentSigningErrorMessage(error) })),
          ),
        ),
      ),
    );
  },
  { functional: true },
);

export const declineDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentSigningService)) => {
    return actions$.pipe(
      ofType(declineDocument),
      exhaustMap(({ target, dto }) =>
        service.decline(target, dto).pipe(
          map((result) => documentSigningActionSuccess({ target, outcome: 'declined', result })),
          catchError((error: unknown) =>
            of(documentSigningActionFailure({ error: documentSigningErrorMessage(error) })),
          ),
        ),
      ),
    );
  },
  { functional: true },
);

export const uploadPaperSignature$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentSigningService)) => {
    return actions$.pipe(
      ofType(uploadPaperSignature),
      exhaustMap(({ target, payload, partyId }) => {
        const request$ =
          partyId && target.kind === 'employee'
            ? service.paperForParty(target.documentId, partyId, payload)
            : service.paper(target, payload);

        return request$.pipe(
          map((result) => documentSigningActionSuccess({ target, outcome: 'paper', result })),
          catchError((error: unknown) =>
            of(documentSigningActionFailure({ error: documentSigningErrorMessage(error) })),
          ),
        );
      }),
    );
  },
  { functional: true },
);

/**
 * After signing, declining or a paper upload the session is reloaded (party status, filled values). Public links of a
 * finished party no longer open a session, so the result state stays the source there.
 */
export const reloadDocumentSigningAfterAction$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(documentSigningActionSuccess),
      filter(({ target }) => target.kind !== 'public'),
      map(({ target }) => loadDocumentSigningSession({ target })),
    );
  },
  { functional: true },
);
