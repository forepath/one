import type { AdminEmployeeProfileDetail, AdminEmployeeProfileListItem } from '@decabill/profiles-api';
import { createAction, props } from '@ngrx/store';

import type { CustomDataChange } from '../../types/custom-data.types';
import type { CreateAdminEmployeeProfileDto, EmployeeProfileDto } from '../../types/profile-requests.types';

export const loadAdminEmployeeProfiles = createAction(
  '[AdminEmployeeProfiles] Load Profiles',
  /** `isQuiet` keeps the table as it is until the answer is there. */
  props<{ search?: string; page?: number; pageSize?: number; isQuiet?: boolean }>(),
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
  props<{ id: string; dto: EmployeeProfileDto; version: string }>(),
);
export const updateAdminEmployeeProfileSuccess = createAction(
  '[AdminEmployeeProfiles] Update Profile Success',
  props<{ profile: AdminEmployeeProfileDetail }>(),
);
export const updateAdminEmployeeProfileFailure = createAction(
  '[AdminEmployeeProfiles] Update Profile Failure',
  props<{ error: string }>(),
);

/** Somebody else has changed the profile in the meantime. Nothing was saved. */
export const adminEmployeeProfileConflict = createAction(
  '[AdminEmployeeProfiles] Conflict',
  props<{ current: AdminEmployeeProfileDetail }>(),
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
  props<{ id: string; change: CustomDataChange }>(),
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
