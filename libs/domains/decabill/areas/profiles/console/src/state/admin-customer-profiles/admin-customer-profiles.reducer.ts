import type { AdminCustomerProfileDetail } from '@decabill/profiles-api';
import type { AdminCustomerProfileListItem, CustomerProfileResponse, ProfileTrustScore } from '@decabill/profiles-api';
import { createReducer, on } from '@ngrx/store';

import { PROFILE_PAGE_SIZE } from '../../constants/list-paging.constants';
import { toPageWindow } from '../../utils/list-paging.utils';

import {
  adminCustomerProfileConflict,
  clearAdminCustomerProfilesMutationError,
  createAdminCustomerProfile,
  createAdminCustomerProfileFailure,
  createAdminCustomerProfileSuccess,
  deleteAdminCustomerProfile,
  deleteAdminCustomerProfileFailure,
  deleteAdminCustomerProfileSuccess,
  loadAdminCustomerProfiles,
  loadAdminCustomerProfilesFailure,
  loadAdminCustomerProfilesSuccess,
  loadAdminCustomerProfileTrustScore,
  loadAdminCustomerProfileTrustScoreFailure,
  loadAdminCustomerProfileTrustScoreSuccess,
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

export interface AdminCustomerProfilesState {
  profiles: AdminCustomerProfileListItem[];
  /** Replace-page paging: server total, 1-based page and its size. */
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  creating: boolean;
  updating: boolean;
  deleting: boolean;
  customDataSaving: boolean;
  trustScoreDetail: ProfileTrustScore | null;
  trustScoreLoading: boolean;
  trustScoreRefreshing: boolean;
  error: string | null;
  /** Last failed write (create / update / delete / custom data): shown in the open dialog or as a toast. Not a load error. */
  mutationError: string | null;
  /** What is saved now, if somebody else has changed the profile while it was open here. */
  conflict: AdminCustomerProfileDetail | null;
  /** Version of a profile that was saved without its new currency. */
  savedVersion: string | null;
  search: string | null;
}

export const initialAdminCustomerProfilesState: AdminCustomerProfilesState = {
  profiles: [],
  total: 0,
  page: 1,
  pageSize: PROFILE_PAGE_SIZE,
  loading: false,
  creating: false,
  updating: false,
  deleting: false,
  customDataSaving: false,
  trustScoreDetail: null,
  trustScoreLoading: false,
  trustScoreRefreshing: false,
  error: null,
  mutationError: null,
  conflict: null,
  savedVersion: null,
  search: null,
};

function toOptionalString(value: string | null | undefined): string | undefined {
  return value ?? undefined;
}

function mapResponseToListItem(profile: CustomerProfileResponse): AdminCustomerProfileListItem {
  return {
    id: profile.id,
    userId: profile.userId,
    customerNumber: profile.customerNumber,
    firstName: toOptionalString(profile.firstName),
    lastName: toOptionalString(profile.lastName),
    company: toOptionalString(profile.company),
    email: toOptionalString(profile.email),
    country: toOptionalString(profile.country),
    isComplete: false,
    stripeCustomerId: toOptionalString(profile.stripeCustomerId),
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

function applyTrustDetail(
  profile: AdminCustomerProfileListItem,
  detail: Pick<ProfileTrustScore, 'profileId' | 'score' | 'level' | 'computedAt'>,
): AdminCustomerProfileListItem {
  if (profile.id !== detail.profileId) {
    return profile;
  }

  return {
    ...profile,
    trustScore: detail.score,
    trustLevel: detail.level,
    trustScoreUpdatedAt: detail.computedAt,
  };
}

export const adminCustomerProfilesReducer = createReducer(
  initialAdminCustomerProfilesState,
  on(loadAdminCustomerProfiles, (state, { search, page, pageSize, isQuiet }) => {
    const window = toPageWindow(page, pageSize ?? state.pageSize);

    return {
      ...state,
      loading: isQuiet ? state.loading : true,
      trustScoreDetail: isQuiet ? state.trustScoreDetail : null,
      error: null,
      page: window.page,
      pageSize: window.pageSize,
      search: search?.trim() ? search.trim() : null,
    };
  }),
  on(loadAdminCustomerProfilesSuccess, (state, { profiles, total }) => ({
    ...state,
    profiles,
    total,
    loading: false,
    error: null,
  })),
  on(loadAdminCustomerProfilesFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error,
  })),
  on(createAdminCustomerProfile, (state) => ({ ...state, creating: true, mutationError: null })),
  on(createAdminCustomerProfileSuccess, (state, { profile }) => ({
    ...state,
    creating: false,
    profiles: [mapResponseToListItem(profile), ...state.profiles],
  })),
  on(createAdminCustomerProfileFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateAdminCustomerProfile, (state) => ({ ...state, updating: true, mutationError: null, conflict: null })),
  on(updateAdminCustomerProfileSuccess, (state, { profile }) => ({
    ...state,
    updating: false,
    profiles: state.profiles.map((item) =>
      item.id === profile.id
        ? {
            ...item,
            firstName: toOptionalString(profile.firstName),
            lastName: toOptionalString(profile.lastName),
            company: toOptionalString(profile.company),
            email: toOptionalString(profile.email),
            country: toOptionalString(profile.country),
            ...(profile.effectiveCurrency
              ? { billingCurrency: profile.billingCurrency ?? null, effectiveCurrency: profile.effectiveCurrency }
              : {}),
            updatedAt: profile.updatedAt,
          }
        : item,
    ),
  })),
  on(updateAdminCustomerProfileFailure, (state, { error, savedVersion }) => ({
    ...state,
    updating: false,
    mutationError: error,
    savedVersion: savedVersion ?? state.savedVersion,
  })),
  on(adminCustomerProfileConflict, (state, { current }) => ({
    ...state,
    updating: false,
    customDataSaving: false,
    conflict: current,
  })),
  on(deleteAdminCustomerProfile, (state) => ({ ...state, deleting: true, mutationError: null })),
  on(deleteAdminCustomerProfileSuccess, (state, { id }) => ({
    ...state,
    deleting: false,
    profiles: state.profiles.filter((profile) => profile.id !== id),
    total: Math.max(0, state.total - (state.profiles.some((profile) => profile.id === id) ? 1 : 0)),
  })),
  on(deleteAdminCustomerProfileFailure, (state, { error }) => ({ ...state, deleting: false, mutationError: error })),
  on(loadAdminCustomerProfileTrustScore, (state) => ({
    ...state,
    trustScoreLoading: true,
    trustScoreDetail: null,
    mutationError: null,
  })),
  on(loadAdminCustomerProfileTrustScoreSuccess, (state, { detail }) => ({
    ...state,
    trustScoreLoading: false,
    trustScoreDetail: detail,
    profiles: state.profiles.map((profile) => applyTrustDetail(profile, detail)),
    mutationError: null,
  })),
  on(loadAdminCustomerProfileTrustScoreFailure, (state, { error }) => ({
    ...state,
    trustScoreLoading: false,
    mutationError: error,
  })),
  on(recomputeAdminCustomerProfileTrustScore, (state) => ({
    ...state,
    trustScoreRefreshing: true,
    mutationError: null,
  })),
  on(recomputeAdminCustomerProfileTrustScoreSuccess, (state, { detail }) => ({
    ...state,
    trustScoreRefreshing: false,
    trustScoreDetail: detail,
    profiles: state.profiles.map((profile) => applyTrustDetail(profile, detail)),
    mutationError: null,
  })),
  on(recomputeAdminCustomerProfileTrustScoreFailure, (state, { error }) => ({
    ...state,
    trustScoreRefreshing: false,
    mutationError: error,
  })),
  on(saveAdminCustomerProfileCustomData, (state) => ({
    ...state,
    customDataSaving: true,
    mutationError: null,
    conflict: null,
  })),
  on(saveAdminCustomerProfileCustomDataSuccess, (state) => ({
    ...state,
    customDataSaving: false,
    mutationError: null,
  })),
  on(saveAdminCustomerProfileCustomDataFailure, (state, { error }) => ({
    ...state,
    customDataSaving: false,
    mutationError: error,
  })),
  on(clearAdminCustomerProfilesMutationError, (state) => ({
    ...state,
    mutationError: null,
    conflict: null,
    savedVersion: null,
  })),
);
