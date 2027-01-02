import { inject } from '@angular/core';
import type { AdminEmployeeProfileDetail } from '@decabill/profiles-api';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';
import { saveCustomDataChange } from '../../utils/custom-data.utils';
import { toPageWindow } from '../../utils/list-paging.utils';

import {
  adminEmployeeProfileConflict,
  createAdminEmployeeProfile,
  createAdminEmployeeProfileFailure,
  createAdminEmployeeProfileSuccess,
  deleteAdminEmployeeProfile,
  deleteAdminEmployeeProfileFailure,
  deleteAdminEmployeeProfileSuccess,
  loadAdminEmployeeProfiles,
  loadAdminEmployeeProfilesFailure,
  loadAdminEmployeeProfilesSuccess,
  saveAdminEmployeeProfileCustomData,
  saveAdminEmployeeProfileCustomDataFailure,
  saveAdminEmployeeProfileCustomDataSuccess,
  updateAdminEmployeeProfile,
  updateAdminEmployeeProfileFailure,
  updateAdminEmployeeProfileSuccess,
} from './admin-employee-profiles.actions';

function normalizeError(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

export const loadAdminEmployeeProfiles$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminEmployeeProfilesService)) =>
    actions$.pipe(
      ofType(loadAdminEmployeeProfiles),
      switchMap(({ search, page, pageSize }) => {
        const { limit, offset } = toPageWindow(page, pageSize);

        return service.list({ limit, offset, search }).pipe(
          map((response) => loadAdminEmployeeProfilesSuccess({ profiles: response.items, total: response.total })),
          catchError((error) => of(loadAdminEmployeeProfilesFailure({ error: normalizeError(error) }))),
        );
      }),
    ),
  { functional: true },
);

export const createAdminEmployeeProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminEmployeeProfilesService)) =>
    actions$.pipe(
      ofType(createAdminEmployeeProfile),
      switchMap(({ dto }) =>
        service.create(dto).pipe(
          map((profile) => createAdminEmployeeProfileSuccess({ profile })),
          catchError((error) => of(createAdminEmployeeProfileFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminEmployeeProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminEmployeeProfilesService)) =>
    actions$.pipe(
      ofType(updateAdminEmployeeProfile),
      switchMap(({ id, dto, version }) =>
        service.update(id, dto, version).pipe(
          map((profile) => updateAdminEmployeeProfileSuccess({ profile })),
          catchError((error) => {
            const current = readEntryConflict<AdminEmployeeProfileDetail>(error);

            return of(
              current
                ? adminEmployeeProfileConflict({ current })
                : updateAdminEmployeeProfileFailure({ error: normalizeError(error) }),
            );
          }),
        ),
      ),
    ),
  { functional: true },
);

export const deleteAdminEmployeeProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminEmployeeProfilesService)) =>
    actions$.pipe(
      ofType(deleteAdminEmployeeProfile),
      switchMap(({ id }) =>
        service.delete(id).pipe(
          map(() => deleteAdminEmployeeProfileSuccess({ id })),
          catchError((error) => of(deleteAdminEmployeeProfileFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const saveAdminEmployeeProfileCustomData$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminEmployeeProfilesService)) =>
    actions$.pipe(
      ofType(saveAdminEmployeeProfileCustomData),
      switchMap(({ id, change }) =>
        saveCustomDataChange(service, id, change).pipe(
          map((detail) => saveAdminEmployeeProfileCustomDataSuccess({ detail })),
          catchError((error) => {
            const current = readEntryConflict<AdminEmployeeProfileDetail>(error);

            return of(
              current
                ? adminEmployeeProfileConflict({ current })
                : saveAdminEmployeeProfileCustomDataFailure({ error: normalizeError(error) }),
            );
          }),
        ),
      ),
    ),
  { functional: true },
);
