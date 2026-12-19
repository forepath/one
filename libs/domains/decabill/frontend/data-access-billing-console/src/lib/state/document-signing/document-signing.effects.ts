import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import {
  readSecondFactorChallenge,
  STEP_UP_2FA_INVALID_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
} from '@forepath/identity/frontend';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, exhaustMap, filter, map, of, switchMap } from 'rxjs';

import { DocumentSigningService } from '../../services/document-signing.service';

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

/** Message of an API error (class-validator lists are joined). */
export function documentSigningErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const nested = (error as { error?: { message?: unknown } }).error;

    if (typeof nested?.message === 'string' && nested.message) {
      return nested.message;
    }

    if (Array.isArray(nested?.message) && nested.message.length > 0) {
      return nested.message.join(' ');
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return 'An unexpected error occurred';
}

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
      switchMap(({ target }) =>
        service.getSession(target).pipe(
          map((session) => loadDocumentSigningSessionSuccess({ session })),
          catchError((error: unknown) =>
            of(
              loadDocumentSigningSessionFailure({
                error: documentSigningErrorMessage(error),
                status: error instanceof HttpErrorResponse ? error.status : null,
              }),
            ),
          ),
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
