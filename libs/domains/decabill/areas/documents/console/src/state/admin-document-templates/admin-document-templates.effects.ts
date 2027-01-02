import { inject } from '@angular/core';
import type { DocumentTemplateResponse } from '@decabill/documents-api';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, mergeMap, of, switchMap } from 'rxjs';

import { AdminDocumentTemplatesService } from '../../services/admin-document-templates.service';
import { pageWindowOf } from '../../utils/page-window.utils';
import { adminDocumentErrorMessage } from '../../utils/request-errors.utils';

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

export const loadAdminDocumentTemplates$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(loadAdminDocumentTemplates),
      switchMap(({ search, page, pageSize, includeArchived }) => {
        const { limit, offset } = pageWindowOf(page, pageSize);

        return service.list({ limit, offset, search, includeArchived }).pipe(
          map((response) => loadAdminDocumentTemplatesSuccess({ items: response.items, total: response.total })),
          catchError((error) => of(loadAdminDocumentTemplatesFailure({ error: adminDocumentErrorMessage(error) }))),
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
          catchError((error) => of(loadAdminDocumentTemplateFailure({ error: adminDocumentErrorMessage(error) }))),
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
          catchError((error) => of(createAdminDocumentTemplateFailure({ error: adminDocumentErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminDocumentTemplate$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentTemplatesService)) =>
    actions$.pipe(
      ofType(updateAdminDocumentTemplate),
      switchMap(({ id, dto, version }) =>
        service.update(id, dto, version).pipe(
          map((template) => updateAdminDocumentTemplateSuccess({ template })),
          catchError((error) =>
            of(
              updateAdminDocumentTemplateFailure({
                error: adminDocumentErrorMessage(error),
                conflict: readEntryConflict<DocumentTemplateResponse>(error),
              }),
            ),
          ),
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
          catchError((error) => of(publishAdminDocumentTemplateFailure({ error: adminDocumentErrorMessage(error) }))),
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
          catchError((error) => of(archiveAdminDocumentTemplateFailure({ error: adminDocumentErrorMessage(error) }))),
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
          catchError((error) =>
            of(loadAdminDocumentTemplateVersionsFailure({ error: adminDocumentErrorMessage(error) })),
          ),
        ),
      ),
    ),
  { functional: true },
);
