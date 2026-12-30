import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, concatMap, map, of, switchMap } from 'rxjs';

import { McpAdminService } from '../../services/mcp-admin.service';
import { normalizeIdentityAppsError as normalizeError } from '../identity-apps/identity-apps.effects';

import {
  loadMcpActivity,
  loadMcpActivityFailure,
  loadMcpActivitySuccess,
  loadMcpOperations,
  loadMcpOperationsFailure,
  loadMcpOperationsSuccess,
  loadMcpSettings,
  loadMcpSettingsFailure,
  loadMcpSettingsSuccess,
  updateMcpSettings,
  updateMcpSettingsFailure,
  updateMcpSettingsSuccess,
} from './mcp-admin.actions';

export const loadMcpSettings$ = createEffect(
  (actions$ = inject(Actions), service = inject(McpAdminService)) =>
    actions$.pipe(
      ofType(loadMcpSettings),
      switchMap(() =>
        service.getSettings().pipe(
          map((settings) => loadMcpSettingsSuccess({ settings })),
          catchError((error) => of(loadMcpSettingsFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateMcpSettings$ = createEffect(
  (actions$ = inject(Actions), service = inject(McpAdminService)) =>
    actions$.pipe(
      ofType(updateMcpSettings),
      concatMap(({ changes }) =>
        service.updateSettings(changes).pipe(
          map((settings) => updateMcpSettingsSuccess({ settings })),
          catchError((error) => of(updateMcpSettingsFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadMcpOperations$ = createEffect(
  (actions$ = inject(Actions), service = inject(McpAdminService)) =>
    actions$.pipe(
      ofType(loadMcpOperations),
      switchMap(() =>
        service.listOperations().pipe(
          map((operations) => loadMcpOperationsSuccess({ operations })),
          catchError((error) => of(loadMcpOperationsFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadMcpActivity$ = createEffect(
  (actions$ = inject(Actions), service = inject(McpAdminService)) =>
    actions$.pipe(
      ofType(loadMcpActivity),
      switchMap(({ query }) =>
        service.listActivity(query).pipe(
          map((activity) => loadMcpActivitySuccess({ activity })),
          catchError((error) => of(loadMcpActivityFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);
