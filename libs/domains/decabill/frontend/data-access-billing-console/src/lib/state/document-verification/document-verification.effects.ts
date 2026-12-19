import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { DocumentVerificationService } from '../../services/document-verification.service';
import { documentSigningErrorMessage } from '../document-signing/document-signing.effects';

import {
  documentVerificationFailure,
  lookupDocumentId,
  lookupDocumentIdSuccess,
  verifyDocumentFile,
  verifyDocumentFileSuccess,
} from './document-verification.actions';

export const verifyDocumentFile$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentVerificationService)) => {
    return actions$.pipe(
      ofType(verifyDocumentFile),
      switchMap(({ file }) =>
        service.verifyFile(file).pipe(
          map((result) => verifyDocumentFileSuccess({ result })),
          catchError((error: unknown) =>
            of(documentVerificationFailure({ error: documentSigningErrorMessage(error) })),
          ),
        ),
      ),
    );
  },
  { functional: true },
);

export const lookupDocumentId$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentVerificationService)) => {
    return actions$.pipe(
      ofType(lookupDocumentId),
      switchMap(({ documentId }) =>
        service.lookupDocumentId(documentId).pipe(
          map((result) => lookupDocumentIdSuccess({ result })),
          catchError((error: unknown) =>
            of(documentVerificationFailure({ error: documentSigningErrorMessage(error) })),
          ),
        ),
      ),
    );
  },
  { functional: true },
);
