import type { AdminSupplierProfileDetail, AdminSupplierProfileListItem } from '@decabill/profiles-api';
import { createAction, props } from '@ngrx/store';

import type { CustomDataChange } from '../../types/custom-data.types';
import type { SupplierProfileDto } from '../../types/profile-requests.types';

export const loadAdminSupplierProfiles = createAction(
  '[AdminSupplierProfiles] Load Profiles',
  /** `isQuiet` keeps the table as it is until the answer is there. */
  props<{ search?: string; page?: number; pageSize?: number; isQuiet?: boolean }>(),
);
export const loadAdminSupplierProfilesSuccess = createAction(
  '[AdminSupplierProfiles] Load Profiles Success',
  props<{ profiles: AdminSupplierProfileListItem[]; total: number }>(),
);
export const loadAdminSupplierProfilesFailure = createAction(
  '[AdminSupplierProfiles] Load Profiles Failure',
  props<{ error: string }>(),
);

export const createAdminSupplierProfile = createAction(
  '[AdminSupplierProfiles] Create Profile',
  props<{ dto: SupplierProfileDto }>(),
);
export const createAdminSupplierProfileSuccess = createAction(
  '[AdminSupplierProfiles] Create Profile Success',
  props<{ profile: AdminSupplierProfileDetail }>(),
);
export const createAdminSupplierProfileFailure = createAction(
  '[AdminSupplierProfiles] Create Profile Failure',
  props<{ error: string }>(),
);

export const updateAdminSupplierProfile = createAction(
  '[AdminSupplierProfiles] Update Profile',
  props<{ id: string; dto: SupplierProfileDto; version: string }>(),
);
export const updateAdminSupplierProfileSuccess = createAction(
  '[AdminSupplierProfiles] Update Profile Success',
  props<{ profile: AdminSupplierProfileDetail }>(),
);
export const updateAdminSupplierProfileFailure = createAction(
  '[AdminSupplierProfiles] Update Profile Failure',
  props<{ error: string }>(),
);

/** Somebody else has changed the profile in the meantime. Nothing was saved. */
export const adminSupplierProfileConflict = createAction(
  '[AdminSupplierProfiles] Conflict',
  props<{ current: AdminSupplierProfileDetail }>(),
);

export const deleteAdminSupplierProfile = createAction(
  '[AdminSupplierProfiles] Delete Profile',
  props<{ id: string }>(),
);
export const deleteAdminSupplierProfileSuccess = createAction(
  '[AdminSupplierProfiles] Delete Profile Success',
  props<{ id: string }>(),
);
export const deleteAdminSupplierProfileFailure = createAction(
  '[AdminSupplierProfiles] Delete Profile Failure',
  props<{ error: string }>(),
);

export const saveAdminSupplierProfileCustomData = createAction(
  '[AdminSupplierProfiles] Save Custom Data',
  props<{ id: string; change: CustomDataChange }>(),
);
export const saveAdminSupplierProfileCustomDataSuccess = createAction(
  '[AdminSupplierProfiles] Save Custom Data Success',
  props<{ detail: AdminSupplierProfileDetail }>(),
);
export const saveAdminSupplierProfileCustomDataFailure = createAction(
  '[AdminSupplierProfiles] Save Custom Data Failure',
  props<{ error: string }>(),
);

/** Clears the last create / update / delete error (a dialog opens fresh). */
export const clearAdminSupplierProfilesMutationError = createAction('[AdminSupplierProfiles] Clear Mutation Error');
