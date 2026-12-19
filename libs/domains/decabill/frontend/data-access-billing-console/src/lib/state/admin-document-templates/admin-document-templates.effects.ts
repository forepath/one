import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, mergeMap, of, switchMap } from 'rxjs';

import { billingPageWindow } from '../../constants/list-paging.constants';
import { AdminDocumentTemplatesService } from '../../services/admin-document-templates.service';

import {
  archiveAdminDocumentTemplate,
  archiveAdminDocumentTemplateFailure,
  archiveAdminDocumentTemplateSuccess,
  createAdminDocumentTemplate,
  createAdminDocumentTemplateFailure,
  createAdminDocumentTemplateSuccess,
  loadAdminDocumentTemplate,
  loadAdminDocumentTemplateFailure,
  loadAdminDocumentTemplates,
  loadAdminDocumentTemplatesFailure,
  loadAdminDocumentTemplatesSuccess,
  loadAdminDocumentTemplateSuccess,
  loadAdminDocumentTemplateVersions,
  loadAdminDocumentTemplateVersionsFailure,
  loadAdminDocumentTemplateVersionsSuccess,
  publishAdminDocumentTemplate,
  publishAdminDocumentTemplateFailure,
  publishAdminDocumentTemplateSuccess,
  unarchiveAdminDocumentTemplate,
  updateAdminDocumentTemplate,
  updateAdminDocumentTemplateFailure,
  updateAdminDocumentTemplateSuccess,
} from './admin-document-templates.actions';

function normalizeError(error: unknown): string {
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

export const loadAdminDocumentTemplates$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(loadAdminDocumentTemplates),
      switchMap(({ search, page, pageSize, includeArchived }) => {
        const { limit, offset } = billingPageWindow(page, pageSize);

        return service.list({ limit, offset, search, includeArchived }).pipe(
          map((response) => loadAdminDocumentTemplatesSuccess({ items: response.items, total: response.total })),
          catchError((error) => of(loadAdminDocumentTemplatesFailure({ error: normalizeError(error) }))),
        );
      }),
    ),
  { functional: true },
);

export const loadAdminDocumentTemplate$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(loadAdminDocumentTemplate),
      switchMap(({ id }) =>
        service.get(id).pipe(
          map((template) => loadAdminDocumentTemplateSuccess({ template })),
          catchError((error) => of(loadAdminDocumentTemplateFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const createAdminDocumentTemplate$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(createAdminDocumentTemplate),
      switchMap(({ dto }) =>
        service.create(dto).pipe(
          map((template) => createAdminDocumentTemplateSuccess({ template })),
          catchError((error) => of(createAdminDocumentTemplateFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminDocumentTemplate$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(updateAdminDocumentTemplate),
      switchMap(({ id, dto }) =>
        service.update(id, dto).pipe(
          map((template) => updateAdminDocumentTemplateSuccess({ template })),
          catchError((error) => of(updateAdminDocumentTemplateFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const publishAdminDocumentTemplate$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(publishAdminDocumentTemplate),
      switchMap(({ id }) =>
        service.publish(id).pipe(
          switchMap((version) =>
            service.get(id).pipe(map((template) => publishAdminDocumentTemplateSuccess({ version, template }))),
          ),
          catchError((error) => of(publishAdminDocumentTemplateFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const archiveAdminDocumentTemplate$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(archiveAdminDocumentTemplate, unarchiveAdminDocumentTemplate),
      mergeMap((action) =>
        (action.type === archiveAdminDocumentTemplate.type
          ? service.archive(action.id)
          : service.unarchive(action.id)
        ).pipe(
          map((template) => archiveAdminDocumentTemplateSuccess({ template })),
          catchError((error) => of(archiveAdminDocumentTemplateFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadAdminDocumentTemplateVersions$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(loadAdminDocumentTemplateVersions),
      switchMap(({ id }) =>
        service.listVersions(id).pipe(
          map((versions) => loadAdminDocumentTemplateVersionsSuccess({ id, versions })),
          catchError((error) => of(loadAdminDocumentTemplateVersionsFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);
