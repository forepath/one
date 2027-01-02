import { inject } from '@angular/core';
import type { AdminSupplierProfileDetail } from '@decabill/profiles-api';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { AdminSupplierProfilesService } from '../../services/admin-supplier-profiles.service';
import { saveCustomDataChange } from '../../utils/custom-data.utils';
import { toPageWindow } from '../../utils/list-paging.utils';

import {
  adminSupplierProfileConflict,
  createAdminSupplierProfile,
  createAdminSupplierProfileFailure,
  createAdminSupplierProfileSuccess,
  deleteAdminSupplierProfile,
  deleteAdminSupplierProfileFailure,
  deleteAdminSupplierProfileSuccess,
  loadAdminSupplierProfiles,
  loadAdminSupplierProfilesFailure,
  loadAdminSupplierProfilesSuccess,
  saveAdminSupplierProfileCustomData,
  saveAdminSupplierProfileCustomDataFailure,
  saveAdminSupplierProfileCustomDataSuccess,
  updateAdminSupplierProfile,
  updateAdminSupplierProfileFailure,
  updateAdminSupplierProfileSuccess,
} from './admin-supplier-profiles.actions';

function normalizeError(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

export const loadAdminSupplierProfiles$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminSupplierProfilesService)) =>
    actions$.pipe(
      ofType(loadAdminSupplierProfiles),
      switchMap(({ search, page, pageSize }) => {
        const { limit, offset } = toPageWindow(page, pageSize);

        return service.list({ limit, offset, search }).pipe(
          map((response) => loadAdminSupplierProfilesSuccess({ profiles: response.items, total: response.total })),
          catchError((error) => of(loadAdminSupplierProfilesFailure({ error: normalizeError(error) }))),
        );
      }),
    ),
  { functional: true },
);

export const createAdminSupplierProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminSupplierProfilesService)) =>
    actions$.pipe(
      ofType(createAdminSupplierProfile),
      switchMap(({ dto }) =>
        service.create(dto).pipe(
          map((profile) => createAdminSupplierProfileSuccess({ profile })),
          catchError((error) => of(createAdminSupplierProfileFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminSupplierProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminSupplierProfilesService)) =>
    actions$.pipe(
      ofType(updateAdminSupplierProfile),
      switchMap(({ id, dto, version }) =>
        service.update(id, dto, version).pipe(
          map((profile) => updateAdminSupplierProfileSuccess({ profile })),
          catchError((error) => {
            const current = readEntryConflict<AdminSupplierProfileDetail>(error);

            return of(
              current
                ? adminSupplierProfileConflict({ current })
                : updateAdminSupplierProfileFailure({ error: normalizeError(error) }),
            );
          }),
        ),
      ),
    ),
  { functional: true },
);

export const deleteAdminSupplierProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminSupplierProfilesService)) =>
    actions$.pipe(
      ofType(deleteAdminSupplierProfile),
      switchMap(({ id }) =>
        service.delete(id).pipe(
          map(() => deleteAdminSupplierProfileSuccess({ id })),
          catchError((error) => of(deleteAdminSupplierProfileFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const saveAdminSupplierProfileCustomData$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminSupplierProfilesService)) =>
    actions$.pipe(
      ofType(saveAdminSupplierProfileCustomData),
      switchMap(({ id, change }) =>
        saveCustomDataChange(service, id, change).pipe(
          map((detail) => saveAdminSupplierProfileCustomDataSuccess({ detail })),
          catchError((error) => {
            const current = readEntryConflict<AdminSupplierProfileDetail>(error);

            return of(
              current
                ? adminSupplierProfileConflict({ current })
                : saveAdminSupplierProfileCustomDataFailure({ error: normalizeError(error) }),
            );
          }),
        ),
      ),
    ),
  { functional: true },
);
