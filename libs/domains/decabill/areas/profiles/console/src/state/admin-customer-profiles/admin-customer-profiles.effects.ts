import { inject } from '@angular/core';
import type { AdminCustomerProfileDetail } from '@decabill/profiles-api';
import { readEntryConflict } from '@forepath/shared/frontend/util-versions';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { AdminCustomerProfilesService } from '../../services/admin-customer-profiles.service';
import { saveCustomDataChange } from '../../utils/custom-data.utils';
import { toPageWindow } from '../../utils/list-paging.utils';

import {
  adminCustomerProfileConflict,
  createAdminCustomerProfile,
  createAdminCustomerProfileFailure,
  createAdminCustomerProfileSuccess,
  deleteAdminCustomerProfile,
  deleteAdminCustomerProfileFailure,
  deleteAdminCustomerProfileSuccess,
  loadAdminCustomerProfiles,
  loadAdminCustomerProfileTrustScore,
  loadAdminCustomerProfileTrustScoreFailure,
  loadAdminCustomerProfileTrustScoreSuccess,
  loadAdminCustomerProfilesFailure,
  loadAdminCustomerProfilesSuccess,
  recomputeAdminCustomerProfileTrustScore,
  recomputeAdminCustomerProfileTrustScoreFailure,
  recomputeAdminCustomerProfileTrustScoreSuccess,
  saveAdminCustomerProfileCustomData,
  saveAdminCustomerProfileCustomDataFailure,
  saveAdminCustomerProfileCustomDataSuccess,
  updateAdminCustomerProfile,
  updateAdminCustomerProfileFailure,
  updateAdminCustomerProfileSuccess,
} from './admin-customer-profiles.actions';

function normalizeError(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

export const loadAdminCustomerProfiles$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminCustomerProfilesService)) =>
    actions$.pipe(
      ofType(loadAdminCustomerProfiles),
      switchMap(({ search, page, pageSize }) => {
        const { limit, offset } = toPageWindow(page, pageSize);

        return service.list({ limit, offset, search }).pipe(
          map((response) => loadAdminCustomerProfilesSuccess({ profiles: response.items, total: response.total })),
          catchError((error) => of(loadAdminCustomerProfilesFailure({ error: normalizeError(error) }))),
        );
      }),
    ),
  { functional: true },
);

export const createAdminCustomerProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminCustomerProfilesService)) =>
    actions$.pipe(
      ofType(createAdminCustomerProfile),
      switchMap(({ dto }) =>
        service.create(dto).pipe(
          map((profile) => createAdminCustomerProfileSuccess({ profile })),
          catchError((error) => of(createAdminCustomerProfileFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const updateAdminCustomerProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminCustomerProfilesService)) =>
    actions$.pipe(
      ofType(updateAdminCustomerProfile),
      switchMap(({ id, dto, version, currency }) => {
        let savedVersion: string | undefined;

        return service.update(id, dto, version).pipe(
          // The billing currency has its own endpoint (only while nothing is open).
          switchMap((profile) => {
            if (currency === undefined) return of(profile);

            savedVersion = profile.version;

            return service.updateCurrency(id, currency, profile.version);
          }),
          map((profile) => updateAdminCustomerProfileSuccess({ profile })),
          catchError((error) => {
            const current = readEntryConflict<AdminCustomerProfileDetail>(error);

            return of(
              current
                ? adminCustomerProfileConflict({ current })
                : updateAdminCustomerProfileFailure({
                    error: normalizeError(error),
                    ...(savedVersion ? { savedVersion } : {}),
                  }),
            );
          }),
        );
      }),
    ),
  { functional: true },
);

export const deleteAdminCustomerProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminCustomerProfilesService)) =>
    actions$.pipe(
      ofType(deleteAdminCustomerProfile),
      switchMap(({ id }) =>
        service.delete(id).pipe(
          map(() => deleteAdminCustomerProfileSuccess({ id })),
          catchError((error) => of(deleteAdminCustomerProfileFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadAdminCustomerProfileTrustScore$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminCustomerProfilesService)) =>
    actions$.pipe(
      ofType(loadAdminCustomerProfileTrustScore),
      switchMap(({ id }) =>
        service.getTrustScore(id).pipe(
          map((detail) => loadAdminCustomerProfileTrustScoreSuccess({ detail })),
          catchError((error) => of(loadAdminCustomerProfileTrustScoreFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const recomputeAdminCustomerProfileTrustScore$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminCustomerProfilesService)) =>
    actions$.pipe(
      ofType(recomputeAdminCustomerProfileTrustScore),
      switchMap(({ id }) =>
        service.recomputeTrustScore(id).pipe(
          map((detail) => recomputeAdminCustomerProfileTrustScoreSuccess({ detail })),
          catchError((error) => of(recomputeAdminCustomerProfileTrustScoreFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

export const saveAdminCustomerProfileCustomData$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminCustomerProfilesService)) =>
    actions$.pipe(
      ofType(saveAdminCustomerProfileCustomData),
      switchMap(({ id, change }) =>
        saveCustomDataChange(service, id, change).pipe(
          map((detail) => saveAdminCustomerProfileCustomDataSuccess({ detail })),
          catchError((error) => {
            const current = readEntryConflict<AdminCustomerProfileDetail>(error);

            return of(
              current
                ? adminCustomerProfileConflict({ current })
                : saveAdminCustomerProfileCustomDataFailure({ error: normalizeError(error) }),
            );
          }),
        ),
      ),
    ),
  { functional: true },
);
