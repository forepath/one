import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { ScriptsService } from '../../services/scripts.service';

import {
  createScript,
  createScriptFailure,
  createScriptSuccess,
  deleteScript,
  deleteScriptFailure,
  deleteScriptSuccess,
  loadScript,
  loadScriptFailure,
  loadScripts,
  loadScriptsBatch,
  loadScriptsFailure,
  loadScriptsSuccess,
  loadScriptSuccess,
  updateScript,
  updateScriptFailure,
  updateScriptSuccess,
} from './scripts.actions';

function normalizeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message);
  }

  return 'An unexpected error occurred';
}

const BATCH_SIZE = 10;

export const loadScripts$ = createEffect(
  (actions$ = inject(Actions), scriptsService = inject(ScriptsService)) => {
    return actions$.pipe(
      ofType(loadScripts),
      switchMap(({ params }) => {
        const batchParams = { limit: BATCH_SIZE, offset: 0, ...params };

        return scriptsService.listScripts(batchParams).pipe(
          switchMap((scripts) => {
            if (scripts.length < BATCH_SIZE) {
              return of(loadScriptsSuccess({ scripts }));
            }

            return of(loadScriptsBatch({ offset: BATCH_SIZE, accumulatedScripts: scripts, params }));
          }),
          catchError((error) => of(loadScriptsFailure({ error: normalizeError(error) }))),
        );
      }),
    );
  },
  { functional: true },
);

export const loadScriptsBatch$ = createEffect(
  (actions$ = inject(Actions), scriptsService = inject(ScriptsService)) => {
    return actions$.pipe(
      ofType(loadScriptsBatch),
      switchMap(({ offset, accumulatedScripts, params }) =>
        scriptsService.listScripts({ limit: BATCH_SIZE, offset, ...params }).pipe(
          switchMap((scripts) => {
            const newAccumulated = [...accumulatedScripts, ...scripts];

            if (scripts.length < BATCH_SIZE) {
              return of(loadScriptsSuccess({ scripts: newAccumulated }));
            }

            return of(
              loadScriptsBatch({
                offset: offset + BATCH_SIZE,
                accumulatedScripts: newAccumulated,
                params,
              }),
            );
          }),
          catchError((error) => of(loadScriptsFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const loadScript$ = createEffect(
  (actions$ = inject(Actions), scriptsService = inject(ScriptsService)) => {
    return actions$.pipe(
      ofType(loadScript),
      switchMap(({ id }) =>
        scriptsService.getScript(id).pipe(
          map((script) => loadScriptSuccess({ script })),
          catchError((error) => of(loadScriptFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const createScript$ = createEffect(
  (actions$ = inject(Actions), scriptsService = inject(ScriptsService)) => {
    return actions$.pipe(
      ofType(createScript),
      switchMap(({ script }) =>
        scriptsService.createScript(script).pipe(
          map((created) => createScriptSuccess({ script: created })),
          catchError((error) => of(createScriptFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const updateScript$ = createEffect(
  (actions$ = inject(Actions), scriptsService = inject(ScriptsService)) => {
    return actions$.pipe(
      ofType(updateScript),
      switchMap(({ id, script }) =>
        scriptsService.updateScript(id, script).pipe(
          map((updated) => updateScriptSuccess({ script: updated })),
          catchError((error) => of(updateScriptFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);

export const deleteScript$ = createEffect(
  (actions$ = inject(Actions), scriptsService = inject(ScriptsService)) => {
    return actions$.pipe(
      ofType(deleteScript),
      switchMap(({ id }) =>
        scriptsService.deleteScript(id).pipe(
          map(() => deleteScriptSuccess({ id })),
          catchError((error) => of(deleteScriptFailure({ error: normalizeError(error) }))),
        ),
      ),
    );
  },
  { functional: true },
);
