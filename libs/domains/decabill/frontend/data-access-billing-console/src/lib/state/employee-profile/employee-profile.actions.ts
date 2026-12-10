import { createAction, props } from '@ngrx/store';

import type { EmployeeProfileResponse } from '../../types/employees.types';

/** Own employee profile of the signed-in admin / manager (read-only). */
export const loadEmployeeProfile = createAction('[Employee Profile] Load Employee Profile');

export const loadEmployeeProfileSuccess = createAction(
  '[Employee Profile] Load Employee Profile Success',
  props<{ profile: EmployeeProfileResponse | null }>(),
);

export const loadEmployeeProfileFailure = createAction(
  '[Employee Profile] Load Employee Profile Failure',
  props<{ error: string }>(),
);

export const clearEmployeeProfile = createAction('[Employee Profile] Clear Employee Profile');
