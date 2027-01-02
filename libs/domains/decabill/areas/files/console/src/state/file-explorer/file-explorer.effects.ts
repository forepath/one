import { inject } from '@angular/core';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { auditTime, catchError, EMPTY, filter, from, map, mergeMap, of, switchMap, tap, withLatestFrom } from 'rxjs';

import { RELOAD_DELAY_MS, RELOAD_REQUESTS } from '../../constants/file-explorer.constants';
import { FilesService } from '../../services/files.service';
import { buildFileExplorerCacheKey, getPathDepth } from '../../utils/file-path.utils';

import {
  downloadFileExplorerArchive,
  downloadFileExplorerArchiveFailure,
  downloadFileExplorerArchiveSuccess,
  downloadFileExplorerByDocumentId,
  downloadFileExplorerByDocumentIdFailure,
  downloadFileExplorerByDocumentIdSuccess,
  downloadFileExplorerFile,
  downloadFileExplorerFileFailure,
  downloadFileExplorerFileSuccess,
  listFileExplorerDirectory,
  listFileExplorerDirectoryFailure,
  listFileExplorerDirectorySuccess,
  refreshFileExplorer,
  reloadFileExplorer,
  reloadFileExplorerDirectorySuccess,
  verifyFileExplorerFile,
  verifyFileExplorerFileFailure,
  verifyFileExplorerFileSuccess,
} from './file-explorer.actions';
import { selectFileExplorerState } from './file-explorer.selectors';

export const listFileExplorerDirectory$ = createEffect(
  (actions$ = inject(Actions), service = inject(FilesService)) =>
    actions$.pipe(
      ofType(listFileExplorerDirectory),
      mergeMap(({ params }) => {
        const path = params.path ?? '';
        const view = params.view ?? 'tenant';
        const viewTenantId = view === 'unified' ? null : (params.viewTenantId ?? null);

        return service.listFolder(params).pipe(
          map((response) =>
            listFileExplorerDirectorySuccess({
              cacheKey: buildFileExplorerCacheKey(view, viewTenantId, path),
              path,
              view: response.view,
              viewTenantId: response.viewTenantId ?? viewTenantId,
              entries: response.entries,
            }),
          ),
          catchError((error: Error) =>
            of(listFileExplorerDirectoryFailure({ error: error.message ?? 'Failed to list files' })),
          ),
        );
      }),
    ),
  { functional: true },
);

export const refreshFileExplorer$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(refreshFileExplorer),
      withLatestFrom(store.select(selectFileExplorerState)),
      switchMap(([, state]) => {
        const paths = [...state.expandedPaths].sort((left, right) => getPathDepth(left) - getPathDepth(right));

        return from(paths).pipe(
          map((path) =>
            listFileExplorerDirectory({
              params: {
                path,
                view: state.view,
                viewTenantId: state.view === 'unified' ? undefined : (state.viewTenantId ?? undefined),
              },
            }),
          ),
        );
      }),
    ),
  { functional: true },
);

export const reloadFileExplorer$ = createEffect(
  (actions$ = inject(Actions), service = inject(FilesService), store = inject(Store)) =>
    actions$.pipe(
      ofType(reloadFileExplorer),
      // One document causes several changes within a moment.
      auditTime(RELOAD_DELAY_MS),
      withLatestFrom(store.select(selectFileExplorerState)),
      switchMap(([, { view, viewTenantId, expandedPaths, directoriesByPath }]) =>
        from(expandedPaths).pipe(
          map((path) => ({ path, cacheKey: buildFileExplorerCacheKey(view, viewTenantId, path) })),
          filter(({ cacheKey }) => cacheKey in directoriesByPath),
          mergeMap(
            ({ path, cacheKey }) =>
              service.listFolder({ path, view, viewTenantId: viewTenantId ?? undefined }).pipe(
                map(({ entries }) => reloadFileExplorerDirectorySuccess({ cacheKey, entries })),
                // Nobody asked for this, so what is shown stays as it is.
                catchError(() => EMPTY),
              ),
            RELOAD_REQUESTS,
          ),
        ),
      ),
    ),
  { functional: true },
);

export const downloadFileExplorerFile$ = createEffect(
  (actions$ = inject(Actions), service = inject(FilesService)) =>
    actions$.pipe(
      ofType(downloadFileExplorerFile),
      switchMap(({ params, fileName }) =>
        service.downloadFile(params).pipe(
          tap((blob) => {
            const name = fileName || params.path?.split('/').pop() || 'download';

            saveFile(blob, name);
          }),
          map(() => downloadFileExplorerFileSuccess()),
          catchError((error: Error) =>
            of(downloadFileExplorerFileFailure({ error: error.message ?? 'Failed to download file' })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const downloadFileExplorerArchive$ = createEffect(
  (actions$ = inject(Actions), service = inject(FilesService)) =>
    actions$.pipe(
      ofType(downloadFileExplorerArchive),
      switchMap(({ params, fileName }) =>
        service.downloadArchive(params).pipe(
          tap((blob) => {
            const folder = params.path?.split('/').filter(Boolean).pop() || 'files';

            saveFile(blob, fileName || `${folder}.zip`);
          }),
          map(() => downloadFileExplorerArchiveSuccess()),
          catchError((error: Error) =>
            of(downloadFileExplorerArchiveFailure({ error: error.message ?? 'Failed to download archive' })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const verifyFileExplorerFile$ = createEffect(
  (actions$ = inject(Actions), service = inject(FilesService)) =>
    actions$.pipe(
      ofType(verifyFileExplorerFile),
      switchMap(({ file }) =>
        service.verifyFile(file).pipe(
          map((result) => verifyFileExplorerFileSuccess({ result })),
          catchError((error: Error) =>
            of(verifyFileExplorerFileFailure({ error: error.message ?? 'Failed to verify file' })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const downloadFileExplorerByDocumentId$ = createEffect(
  (actions$ = inject(Actions), service = inject(FilesService)) =>
    actions$.pipe(
      ofType(downloadFileExplorerByDocumentId),
      switchMap(({ documentId }) =>
        service.downloadByDocumentId(documentId).pipe(
          tap(({ blob, fileName }) => {
            saveFile(blob, fileName);
          }),
          map(() => downloadFileExplorerByDocumentIdSuccess()),
          catchError((error: Error) =>
            of(
              downloadFileExplorerByDocumentIdFailure({
                error: error.message ?? 'Failed to download file by document ID',
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

/** Downloads from the tree run without a dialog, so a failure is a message. */
export const reportFileExplorerDownloadFailure$ = createEffect(
  (actions$ = inject(Actions), notify = inject(NOTIFY)) =>
    actions$.pipe(
      ofType(downloadFileExplorerFileFailure, downloadFileExplorerArchiveFailure),
      tap(({ error }) => notify.error(error)),
    ),
  { functional: true, dispatch: false },
);
