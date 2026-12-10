import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';
import {
  createAdminEmployeeProfileSuccess,
  deleteAdminEmployeeProfileSuccess,
  updateAdminEmployeeProfileSuccess,
} from '../admin-employee-profiles/admin-employee-profiles.actions';

import {
  loadEmployeeProfile,
  loadEmployeeProfileFailure,
  loadEmployeeProfileSuccess,
} from './employee-profile.actions';

function normalizeError(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

export const loadEmployeeProfile$ = createEffect(
  (actions$ = inject(Actions), service = inject(AdminEmployeeProfilesService)) =>
    actions$.pipe(
      ofType(loadEmployeeProfile),
      switchMap(() =>
        service.getOwn().pipe(
          map((profile) => loadEmployeeProfileSuccess({ profile: profile ?? null })),
          catchError((error) => of(loadEmployeeProfileFailure({ error: normalizeError(error) }))),
        ),
      ),
    ),
  { functional: true },
);

/** An admin may create, change or delete their own employee profile on the Employees page: refresh the own one. */
export const reloadEmployeeProfileAfterAdminChange$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(createAdminEmployeeProfileSuccess, updateAdminEmployeeProfileSuccess, deleteAdminEmployeeProfileSuccess),
      map(() => loadEmployeeProfile()),
    ),
  { functional: true },
);
