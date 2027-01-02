import { inject } from '@angular/core';
import type { DocumentBuildingBlockResponse } from '@decabill/documents-api';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, mergeMap, of, switchMap } from 'rxjs';

import { AdminDocumentBuildingBlocksService } from '../../services/admin-document-building-blocks.service';
import { pageWindowOf } from '../../utils/page-window.utils';
import { adminDocumentErrorMessage } from '../../utils/request-errors.utils';

import {
  archiveAdminDocumentBlock,
  archiveAdminDocumentBlockFailure,
  archiveAdminDocumentBlockSuccess,
  createAdminDocumentBlock,
  createAdminDocumentBlockFailure,
  createAdminDocumentBlockSuccess,
  loadAdminDocumentBlock,
  loadAdminDocumentBlockFailure,
  loadAdminDocumentBlocks,
  loadAdminDocumentBlocksFailure,
  loadAdminDocumentBlocksSuccess,
  loadAdminDocumentBlockSuccess,
  loadAdminDocumentBlockVersions,
  loadAdminDocumentBlockVersionsFailure,
  loadAdminDocumentBlockVersionsSuccess,
  publishAdminDocumentBlock,
  publishAdminDocumentBlockFailure,
  publishAdminDocumentBlockSuccess,
  unarchiveAdminDocumentBlock,
  updateAdminDocumentBlock,
  updateAdminDocumentBlockFailure,
  updateAdminDocumentBlockSuccess,
} from './admin-document-blocks.actions';

export const loadAdminDocumentBlocks$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(loadAdminDocumentBlocks),
      switchMap(({ search, page, pageSize, includeArchived }) => {
        const { limit, offset } = pageWindowOf(page, pageSize);

        return service.list({ limit, offset, search, includeArchived }).pipe(
          map((response) => loadAdminDocumentBlocksSuccess({ items: response.items, total: response.total })),
          catchError((error) => of(loadAdminDocumentBlocksFailure({ error: adminDocumentErrorMessage(error) }))),
        );
      }),
    ),
  { functional: true },
);

export const loadAdminDocumentBlock$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(loadAdminDocumentBlock),
      switchMap(({ id }) =>
        service.get(id).pipe(
          map((block) => loadAdminDocumentBlockSuccess({ block })),
          catchError((error) => of(loadAdminDocumentBlockFailure({ error: adminDocumentErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const createAdminDocumentBlock$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(createAdminDocumentBlock),
      switchMap(({ dto }) =>
        service.create(dto).pipe(
          map((block) => createAdminDocumentBlockSuccess({ block })),
          catchError((error) => of(createAdminDocumentBlockFailure({ error: adminDocumentErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminDocumentBlock$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(updateAdminDocumentBlock),
      switchMap(({ id, dto, version }) =>
        service.update(id, dto, version).pipe(
          map((block) => updateAdminDocumentBlockSuccess({ block })),
          catchError((error) =>
            of(
              updateAdminDocumentBlockFailure({
                error: adminDocumentErrorMessage(error),
                conflict: readEntryConflict<DocumentBuildingBlockResponse>(error),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const publishAdminDocumentBlock$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(publishAdminDocumentBlock),
      switchMap(({ id }) =>
        service.publish(id).pipe(
          switchMap((version) =>
            service.get(id).pipe(map((block) => publishAdminDocumentBlockSuccess({ version, block }))),
          ),
          catchError((error) => of(publishAdminDocumentBlockFailure({ error: adminDocumentErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const archiveAdminDocumentBlock$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(archiveAdminDocumentBlock, unarchiveAdminDocumentBlock),
      mergeMap((action) =>
        (action.type === archiveAdminDocumentBlock.type
          ? service.archive(action.id)
          : service.unarchive(action.id)
        ).pipe(
          map((block) => archiveAdminDocumentBlockSuccess({ block })),
          catchError((error) => of(archiveAdminDocumentBlockFailure({ error: adminDocumentErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadAdminDocumentBlockVersions$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(loadAdminDocumentBlockVersions),
      switchMap(({ id }) =>
        service.listVersions(id).pipe(
          map((versions) => loadAdminDocumentBlockVersionsSuccess({ id, versions })),
          catchError((error) => of(loadAdminDocumentBlockVersionsFailure({ error: adminDocumentErrorMessage(error) }))),
        ),
      ),
    ),
  { functional: true },
);
