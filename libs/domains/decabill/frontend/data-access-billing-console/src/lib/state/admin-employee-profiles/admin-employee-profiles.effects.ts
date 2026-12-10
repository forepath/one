import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, concatMap, from, map, of, switchMap, toArray } from 'rxjs';

import { billingPageWindow } from '../../constants/list-paging.constants';
import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';
import type { AdminEmployeeProfileDetail } from '../../types/employees.types';

import {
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

type CustomDataMutation =
  | { type: 'add'; key: string; value: string }
  | { type: 'update'; key: string; value: string }
  | { type: 'delete'; key: string };

function buildCustomDataMutations(
  original: Record<string, string>,
  next: Record<string, string>,
): CustomDataMutation[] {
  const mutations: CustomDataMutation[] = [];
  const originalKeys = new Set(Object.keys(original));
  const nextKeys = new Set(Object.keys(next));

  for (const key of nextKeys) {
    if (!originalKeys.has(key)) {
      mutations.push({ type: 'add', key, value: next[key] });
    } else if (original[key] !== next[key]) {
      mutations.push({ type: 'update', key, value: next[key] });
    }
  }

  for (const key of originalKeys) {
    if (!nextKeys.has(key)) {
      mutations.push({ type: 'delete', key });
    }
  }

  return mutations;
}

export const loadAdminEmployeeProfiles$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminEmployeeProfilesService)) =>
    actions$.pipe(
      ofType(loadAdminEmployeeProfiles),
      switchMap(({ search, page, pageSize }) => {
        const { limit, offset } = billingPageWindow(page, pageSize);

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
      switchMap(({ id, dto }) =>
        service.update(id, dto).pipe(
          map((profile) => updateAdminEmployeeProfileSuccess({ profile })),
          catchError((error) => of(updateAdminEmployeeProfileFailure({ error: normalizeError(error) }))),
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
      switchMap(({ id, original, next }) => {
        const mutations = buildCustomDataMutations(original, next);

        if (mutations.length === 0) {
          return service.getById(id).pipe(
            map((detail) => saveAdminEmployeeProfileCustomDataSuccess({ detail })),
            catchError((error) => of(saveAdminEmployeeProfileCustomDataFailure({ error: normalizeError(error) }))),
          );
        }

        return from(mutations).pipe(
          concatMap((mutation) => {
            if (mutation.type === 'add') {
              return service.addCustomData(id, { key: mutation.key, value: mutation.value });
            }

            if (mutation.type === 'update') {
              return service.updateCustomData(id, mutation.key, { value: mutation.value });
            }

            return service.deleteCustomData(id, mutation.key);
          }),
          toArray(),
          map((results: AdminEmployeeProfileDetail[]) => {
            const detail = results[results.length - 1];

            return saveAdminEmployeeProfileCustomDataSuccess({ detail });
          }),
          catchError((error) => of(saveAdminEmployeeProfileCustomDataFailure({ error: normalizeError(error) }))),
        );
      }),
    ),
  { functional: true },
);
