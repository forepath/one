import type {
  AdminCustomerProfileDetail,
  AdminCustomerProfileListItem,
  CustomerProfileResponse,
  ProfileTrustScore,
} from '@decabill/profiles-api';
import { createAction, props } from '@ngrx/store';

import type { CustomDataChange } from '../../types/custom-data.types';
import type { CreateAdminCustomerProfileDto, CustomerProfileDto } from '../../types/profile-requests.types';

export const loadAdminCustomerProfiles = createAction(
  '[AdminCustomerProfiles] Load Profiles',
  /** `isQuiet` keeps the table as it is until the answer is there. */
  props<{ search?: string; page?: number; pageSize?: number; isQuiet?: boolean }>(),
);
export const loadAdminCustomerProfilesSuccess = createAction(
  '[AdminCustomerProfiles] Load Profiles Success',
  props<{ profiles: AdminCustomerProfileListItem[]; total: number }>(),
);
export const loadAdminCustomerProfilesFailure = createAction(
  '[AdminCustomerProfiles] Load Profiles Failure',
  props<{ error: string }>(),
);

export const createAdminCustomerProfile = createAction(
  '[AdminCustomerProfiles] Create Profile',
  props<{ dto: CreateAdminCustomerProfileDto }>(),
);
export const createAdminCustomerProfileSuccess = createAction(
  '[AdminCustomerProfiles] Create Profile Success',
  props<{ profile: CustomerProfileResponse }>(),
);
export const createAdminCustomerProfileFailure = createAction(
  '[AdminCustomerProfiles] Create Profile Failure',
  props<{ error: string }>(),
);

export const updateAdminCustomerProfile = createAction(
  '[AdminCustomerProfiles] Update Profile',
  /** `currency`: new billing currency (`null` = tenant default), changed after the profile; omit to keep it. */
  props<{ id: string; dto: CustomerProfileDto; version: string; currency?: string | null }>(),
);
export const updateAdminCustomerProfileSuccess = createAction(
  '[AdminCustomerProfiles] Update Profile Success',
  props<{ profile: CustomerProfileResponse }>(),
);
export const updateAdminCustomerProfileFailure = createAction(
  '[AdminCustomerProfiles] Update Profile Failure',
  /** `savedVersion`: the profile itself was saved, only its currency was not. */
  props<{ error: string; savedVersion?: string }>(),
);

/** Somebody else has changed the profile in the meantime. Nothing was saved. */
export const adminCustomerProfileConflict = createAction(
  '[AdminCustomerProfiles] Conflict',
  props<{ current: AdminCustomerProfileDetail }>(),
);

export const deleteAdminCustomerProfile = createAction(
  '[AdminCustomerProfiles] Delete Profile',
  props<{ id: string }>(),
);
export const deleteAdminCustomerProfileSuccess = createAction(
  '[AdminCustomerProfiles] Delete Profile Success',
  props<{ id: string }>(),
);
export const deleteAdminCustomerProfileFailure = createAction(
  '[AdminCustomerProfiles] Delete Profile Failure',
  props<{ error: string }>(),
);

export const loadAdminCustomerProfileTrustScore = createAction(
  '[AdminCustomerProfiles] Load Trust Score',
  props<{ id: string }>(),
);
export const loadAdminCustomerProfileTrustScoreSuccess = createAction(
  '[AdminCustomerProfiles] Load Trust Score Success',
  props<{ detail: ProfileTrustScore }>(),
);
export const loadAdminCustomerProfileTrustScoreFailure = createAction(
  '[AdminCustomerProfiles] Load Trust Score Failure',
  props<{ error: string }>(),
);

export const recomputeAdminCustomerProfileTrustScore = createAction(
  '[AdminCustomerProfiles] Recompute Trust Score',
  props<{ id: string }>(),
);
export const recomputeAdminCustomerProfileTrustScoreSuccess = createAction(
  '[AdminCustomerProfiles] Recompute Trust Score Success',
  props<{ detail: ProfileTrustScore }>(),
);
export const recomputeAdminCustomerProfileTrustScoreFailure = createAction(
  '[AdminCustomerProfiles] Recompute Trust Score Failure',
  props<{ error: string }>(),
);

export const saveAdminCustomerProfileCustomData = createAction(
  '[AdminCustomerProfiles] Save Custom Data',
  props<{ id: string; change: CustomDataChange }>(),
);
export const saveAdminCustomerProfileCustomDataSuccess = createAction(
  '[AdminCustomerProfiles] Save Custom Data Success',
  props<{ detail: AdminCustomerProfileDetail }>(),
);
export const saveAdminCustomerProfileCustomDataFailure = createAction(
  '[AdminCustomerProfiles] Save Custom Data Failure',
  props<{ error: string }>(),
);

/** Clears the last create / update / delete error (a dialog opens fresh). */
export const clearAdminCustomerProfilesMutationError = createAction('[AdminCustomerProfiles] Clear Mutation Error');
