import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, mergeMap, of, switchMap } from 'rxjs';

import { billingPageWindow } from '../../constants/list-paging.constants';
import { AdminDocumentBuildingBlocksService } from '../../services/admin-document-building-blocks.service';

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

export const loadAdminDocumentBlocks$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(loadAdminDocumentBlocks),
      switchMap(({ search, page, pageSize, includeArchived }) => {
        const { limit, offset } = billingPageWindow(page, pageSize);

        return service.list({ limit, offset, search, includeArchived }).pipe(
          map((response) => loadAdminDocumentBlocksSuccess({ items: response.items, total: response.total })),
          catchError((error) => of(loadAdminDocumentBlocksFailure({ error: normalizeError(error) }))),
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
          catchError((error) => of(loadAdminDocumentBlockFailure({ error: normalizeError(error) }))),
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
          catchError((error) => of(createAdminDocumentBlockFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminDocumentBlock$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminDocumentBuildingBlocksService)) =>
    actions$.pipe(
      ofType(updateAdminDocumentBlock),
      switchMap(({ id, dto }) =>
        service.update(id, dto).pipe(
          map((block) => updateAdminDocumentBlockSuccess({ block })),
          catchError((error) => of(updateAdminDocumentBlockFailure({ error: normalizeError(error) }))),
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
          catchError((error) => of(publishAdminDocumentBlockFailure({ error: normalizeError(error) }))),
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
          catchError((error) => of(archiveAdminDocumentBlockFailure({ error: normalizeError(error) }))),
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
          catchError((error) => of(loadAdminDocumentBlockVersionsFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);
