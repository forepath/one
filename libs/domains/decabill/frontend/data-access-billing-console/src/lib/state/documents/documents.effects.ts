import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { DocumentsService } from '../../services/documents.service';
import { documentSigningActionSuccess } from '../document-signing/document-signing.actions';
import { documentSigningErrorMessage } from '../document-signing/document-signing.effects';

import {
  loadDocumentDetail,
  loadDocumentDetailFailure,
  loadDocumentDetailSuccess,
  loadDocuments,
  loadDocumentsFailure,
  loadDocumentsSuccess,
  loadDocumentsToSign,
  loadDocumentsToSignFailure,
  loadDocumentsToSignSuccess,
} from './documents.actions';

/** Upper bound of the "to sign" list (open signature requests of one customer). */
export const DOCUMENTS_TO_SIGN_LIMIT = 100;

export const loadDocumentsToSign$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentsService)) => {
    return actions$.pipe(
      ofType(loadDocumentsToSign),
      switchMap(() =>
        service.list({ status: 'in_progress', limit: DOCUMENTS_TO_SIGN_LIMIT, offset: 0 }).pipe(
          map((page) => loadDocumentsToSignSuccess({ page })),
          catchError((error: unknown) => of(loadDocumentsToSignFailure({ error: documentSigningErrorMessage(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const loadDocuments$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentsService)) => {
    return actions$.pipe(
      ofType(loadDocuments),
      switchMap(({ params }) =>
        service.list(params).pipe(
          map((page) => loadDocumentsSuccess({ page })),
          catchError((error: unknown) => of(loadDocumentsFailure({ error: documentSigningErrorMessage(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const loadDocumentDetail$ = createEffect(
  (actions$ = inject(Actions), service = inject(DocumentsService)) => {
    return actions$.pipe(
      ofType(loadDocumentDetail),
      switchMap(({ id }) =>
        service.get(id).pipe(
          map((document) => loadDocumentDetailSuccess({ document })),
          catchError((error: unknown) => of(loadDocumentDetailFailure({ error: documentSigningErrorMessage(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

/** A customer signed or declined: the detail (party status, final PDF) and the "to sign" list change. */
export const reloadDocumentsAfterSigning$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(documentSigningActionSuccess),
      switchMap(({ target }) =>
        target.kind === 'customer' ? of(loadDocumentDetail({ id: target.documentId }), loadDocumentsToSign()) : of(),
      ),
    );
  },
  { functional: true },
);
