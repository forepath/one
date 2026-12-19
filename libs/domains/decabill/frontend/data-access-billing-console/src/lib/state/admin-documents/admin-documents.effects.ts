import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, mergeMap, Observable, of, switchMap } from 'rxjs';

import { billingPageWindow } from '../../constants/list-paging.constants';
import { AdminDocumentsService } from '../../services/admin-documents.service';
import type { AdminDocumentDetail } from '../../types/documents.types';

import {
  addAdminDocumentLink,
  adminDocumentActionFailure,
  adminDocumentChanged,
  createAdminDocument,
  createAdminDocumentFailure,
  createAdminDocumentSuccess,
  deleteAdminDocument,
  deleteAdminDocumentSuccess,
  deliverAdminDocument,
  deliverAdminDocumentSuccess,
  loadAdminDocument,
  loadAdminDocumentFailure,
  loadAdminDocuments,
  loadAdminDocumentsFailure,
  loadAdminDocumentsSuccess,
  loadAdminDocumentSuccess,
  removeAdminDocumentLink,
  replaceAdminDocumentParty,
  resendAdminDocumentInvitation,
  sendAdminDocument,
  updateAdminDocument,
  voidAdminDocument,
  type AdminDocumentAction,
} from './admin-documents.actions';

/** Error text of a failed request (server message when there is one). */
export function adminDocumentErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const body = (error as { error?: unknown }).error;

    if (body && typeof body === 'object' && 'message' in body) {
      const message = (body as { message?: unknown }).message;

      return Array.isArray(message) ? message.join(', ') : String(message);
    }
  }

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

function changed(request: Observable<AdminDocumentDetail>, action: AdminDocumentAction) {
  return request.pipe(
    map((document) => adminDocumentChanged({ document, action })),
    catchError((error) => of(adminDocumentActionFailure({ error: adminDocumentErrorMessage(error), action }))),
  );
}

export const loadAdminDocuments$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(loadAdminDocuments),
      switchMap(({ search, page, pageSize, status }) => {
        const { limit, offset } = billingPageWindow(page, pageSize);

        return service.list({ limit, offset, search, status: status ?? undefined }).pipe(
          map((response) => loadAdminDocumentsSuccess({ items: response.items, total: response.total })),
          catchError((error) => of(loadAdminDocumentsFailure({ error: adminDocumentErrorMessage(error) }))),
        );
      }),
    ),
  { functional: true },
);

export const loadAdminDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(loadAdminDocument),
      switchMap(({ id }) =>
        service.get(id).pipe(
          map((document) => loadAdminDocumentSuccess({ document })),
          catchError((error) => of(loadAdminDocumentFailure({ error: adminDocumentErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const createAdminDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(createAdminDocument),
      switchMap(({ dto }) =>
        service.create(dto).pipe(
          map((document) => createAdminDocumentSuccess({ document })),
          catchError((error) => of(createAdminDocumentFailure({ error: adminDocumentErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(updateAdminDocument),
      switchMap(({ id, dto }) => changed(service.update(id, dto), 'update')),
    ),
  { functional: true },
);

export const sendAdminDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(sendAdminDocument),
      mergeMap(({ id }) => changed(service.send(id), 'send')),
    ),
  { functional: true },
);

export const voidAdminDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(voidAdminDocument),
      mergeMap(({ id, reason }) => changed(service.void(id, reason), 'void')),
    ),
  { functional: true },
);

export const replaceAdminDocumentParty$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(replaceAdminDocumentParty),
      mergeMap(({ id, partyId, dto }) => changed(service.replaceParty(id, partyId, dto), 'replace')),
    ),
  { functional: true },
);

export const resendAdminDocumentInvitation$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(resendAdminDocumentInvitation),
      mergeMap(({ id, partyId }) => changed(service.resend(id, partyId), 'resend')),
    ),
  { functional: true },
);

export const addAdminDocumentLink$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(addAdminDocumentLink),
      mergeMap(({ id, link }) => changed(service.addLink(id, link), 'addLink')),
    ),
  { functional: true },
);

export const removeAdminDocumentLink$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(removeAdminDocumentLink),
      mergeMap(({ id, linkId }) => changed(service.removeLink(id, linkId), 'removeLink')),
    ),
  { functional: true },
);

export const deliverAdminDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(deliverAdminDocument),
      mergeMap(({ id, channel }) =>
        service.deliver(id, channel).pipe(
          switchMap((job) => service.get(id).pipe(map((document) => deliverAdminDocumentSuccess({ job, document })))),
          catchError((error) =>
            of(adminDocumentActionFailure({ error: adminDocumentErrorMessage(error), action: 'deliver' })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const deleteAdminDocument$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentsService)) =>
    actions$.pipe(
      ofType(deleteAdminDocument),
      mergeMap(({ id }) =>
        service.delete(id).pipe(
          map(() => deleteAdminDocumentSuccess({ id })),
          catchError((error) =>
            of(adminDocumentActionFailure({ error: adminDocumentErrorMessage(error), action: 'delete' })),
          ),
        ),
      ),
    ),
  { functional: true },
);
