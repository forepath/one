import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { ContextImportAdminService } from '../../services/context-import-admin.service';

import {
  clearExternalImportMarkers,
  clearExternalImportMarkersFailure,
  clearExternalImportMarkersSuccess,
  createAtlassianConnection,
  createAtlassianConnectionFailure,
  createAtlassianConnectionSuccess,
  createExternalImportConfig,
  createExternalImportConfigFailure,
  createExternalImportConfigSuccess,
  deleteAtlassianConnection,
  deleteAtlassianConnectionFailure,
  deleteAtlassianConnectionSuccess,
  deleteExternalImportConfig,
  deleteExternalImportConfigFailure,
  deleteExternalImportConfigSuccess,
  loadAtlassianConnections,
  loadAtlassianConnectionsFailure,
  loadAtlassianConnectionsSuccess,
  runExternalImportConfig,
  runExternalImportConfigFailure,
  runExternalImportConfigSuccess,
  testAtlassianConnection,
  testAtlassianConnectionFailure,
  testAtlassianConnectionSuccess,
  updateAtlassianConnection,
  updateAtlassianConnectionFailure,
  updateAtlassianConnectionSuccess,
  updateExternalImportConfig,
  updateExternalImportConfigFailure,
  updateExternalImportConfigSuccess,
} from './context-import.actions';

function normalizeError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    return error.error?.message ?? error.message ?? String(error.status);
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return 'An unexpected error occurred';
}

export const loadAtlassianConnections$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(loadAtlassianConnections),
      switchMap(({ search }) => {
        const listParams = {
          limit: 500,
          offset: 0,
          search: search?.trim() || undefined,
        };

        return svc.listConnections(listParams).pipe(
          map((connections) => loadAtlassianConnectionsSuccess({ connections })),
          catchError((error) => of(loadAtlassianConnectionsFailure({ error: normalizeError(error) }))),
        );
      }),
    );
  },
  { functional: true },
);

export const createAtlassianConnection$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(createAtlassianConnection),
      switchMap(({ dto }) =>
        svc.createConnection(dto).pipe(
          map((connection) => createAtlassianConnectionSuccess({ connection })),
          catchError((error) => of(createAtlassianConnectionFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const updateAtlassianConnection$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(updateAtlassianConnection),
      switchMap(({ id, dto }) =>
        svc.updateConnection(id, dto).pipe(
          map((connection) => updateAtlassianConnectionSuccess({ connection })),
          catchError((error) => of(updateAtlassianConnectionFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const deleteAtlassianConnection$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(deleteAtlassianConnection),
      switchMap(({ id }) =>
        svc.deleteConnection(id).pipe(
          map(() => deleteAtlassianConnectionSuccess({ id })),
          catchError((error) => of(deleteAtlassianConnectionFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const testAtlassianConnection$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(testAtlassianConnection),
      switchMap(({ id }) =>
        svc.testConnection(id).pipe(
          map((result) => testAtlassianConnectionSuccess({ connectionId: id, result })),
          catchError((error) => of(testAtlassianConnectionFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const createExternalImportConfig$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(createExternalImportConfig),
      switchMap(({ dto }) =>
        svc.createConfig(dto).pipe(
          map((config) => createExternalImportConfigSuccess({ config })),
          catchError((error) => of(createExternalImportConfigFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const updateExternalImportConfig$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(updateExternalImportConfig),
      switchMap(({ id, dto }) =>
        svc.updateConfig(id, dto).pipe(
          map((config) => updateExternalImportConfigSuccess({ config })),
          catchError((error) => of(updateExternalImportConfigFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const deleteExternalImportConfig$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(deleteExternalImportConfig),
      switchMap(({ id }) =>
        svc.deleteConfig(id).pipe(
          map(() => deleteExternalImportConfigSuccess({ id })),
          catchError((error) => of(deleteExternalImportConfigFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const runExternalImportConfig$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(runExternalImportConfig),
      switchMap(({ id }) =>
        svc.runConfig(id).pipe(
          // No full reload: the admin page refreshes its current table page on success.
          map(() => runExternalImportConfigSuccess({ id })),
          catchError((error) => of(runExternalImportConfigFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const clearExternalImportMarkers$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ContextImportAdminService)) => {
    return actions$.pipe(
      ofType(clearExternalImportMarkers),
      switchMap(({ id }) =>
        svc.clearMarkers(id).pipe(
          switchMap(() => of(clearExternalImportMarkersSuccess({ id }))),
          catchError((error) => of(clearExternalImportMarkersFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);
