import { createAction, props } from '@ngrx/store';

import type {
  AdminEmployeeProfileDetail,
  AdminEmployeeProfileListItem,
  CreateAdminEmployeeProfileDto,
  EmployeeProfileDto,
} from '../../types/employees.types';

export const loadAdminEmployeeProfiles = createAction(
  '[AdminEmployeeProfiles] Load Profiles',
  props<{ search?: string; page?: number; pageSize?: number }>(),
);
export const loadAdminEmployeeProfilesSuccess = createAction(
  '[AdminEmployeeProfiles] Load Profiles Success',
  props<{ profiles: AdminEmployeeProfileListItem[]; total: number }>(),
);
export const loadAdminEmployeeProfilesFailure = createAction(
  '[AdminEmployeeProfiles] Load Profiles Failure',
  props<{ error: string }>(),
);

export const createAdminEmployeeProfile = createAction(
  '[AdminEmployeeProfiles] Create Profile',
  props<{ dto: CreateAdminEmployeeProfileDto }>(),
);
export const createAdminEmployeeProfileSuccess = createAction(
  '[AdminEmployeeProfiles] Create Profile Success',
  props<{ profile: AdminEmployeeProfileDetail }>(),
);
export const createAdminEmployeeProfileFailure = createAction(
  '[AdminEmployeeProfiles] Create Profile Failure',
  props<{ error: string }>(),
);

export const updateAdminEmployeeProfile = createAction(
  '[AdminEmployeeProfiles] Update Profile',
  props<{ id: string; dto: EmployeeProfileDto }>(),
);
export const updateAdminEmployeeProfileSuccess = createAction(
  '[AdminEmployeeProfiles] Update Profile Success',
  props<{ profile: AdminEmployeeProfileDetail }>(),
);
export const updateAdminEmployeeProfileFailure = createAction(
  '[AdminEmployeeProfiles] Update Profile Failure',
  props<{ error: string }>(),
);

export const deleteAdminEmployeeProfile = createAction(
  '[AdminEmployeeProfiles] Delete Profile',
  props<{ id: string }>(),
);
export const deleteAdminEmployeeProfileSuccess = createAction(
  '[AdminEmployeeProfiles] Delete Profile Success',
  props<{ id: string }>(),
);
export const deleteAdminEmployeeProfileFailure = createAction(
  '[AdminEmployeeProfiles] Delete Profile Failure',
  props<{ error: string }>(),
);

export const saveAdminEmployeeProfileCustomData = createAction(
  '[AdminEmployeeProfiles] Save Custom Data',
  props<{ id: string; original: Record<string, string>; next: Record<string, string> }>(),
);
export const saveAdminEmployeeProfileCustomDataSuccess = createAction(
  '[AdminEmployeeProfiles] Save Custom Data Success',
  props<{ detail: AdminEmployeeProfileDetail }>(),
);
export const saveAdminEmployeeProfileCustomDataFailure = createAction(
  '[AdminEmployeeProfiles] Save Custom Data Failure',
  props<{ error: string }>(),
);

/** Clears the last create / update / delete error (a dialog opens fresh). */
export const clearAdminEmployeeProfilesMutationError = createAction('[AdminEmployeeProfiles] Clear Mutation Error');
