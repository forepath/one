import type { AdminSupplierProfileDetail } from '@decabill/profiles-api';
import type { AdminSupplierProfileListItem } from '@decabill/profiles-api';
import { createReducer, on } from '@ngrx/store';

import { PROFILE_PAGE_SIZE } from '../../constants/list-paging.constants';
import { toPageWindow } from '../../utils/list-paging.utils';

import {
  adminSupplierProfileConflict,
  clearAdminSupplierProfilesMutationError,
  createAdminSupplierProfile,
  createAdminSupplierProfileFailure,
  createAdminSupplierProfileSuccess,
  deleteAdminSupplierProfile,
  deleteAdminSupplierProfileFailure,
  deleteAdminSupplierProfileSuccess,
  loadAdminSupplierProfiles,
  loadAdminSupplierProfilesFailure,
  loadAdminSupplierProfilesSuccess,
  saveAdminSupplierProfileCustomData,
  saveAdminSupplierProfileCustomDataFailure,
  saveAdminSupplierProfileCustomDataSuccess,
  updateAdminSupplierProfile,
  updateAdminSupplierProfileFailure,
  updateAdminSupplierProfileSuccess,
} from './admin-supplier-profiles.actions';

export interface AdminSupplierProfilesState {
  profiles: AdminSupplierProfileListItem[];
  /** Replace-page paging: server total, 1-based page and its size. */
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  creating: boolean;
  updating: boolean;
  deleting: boolean;
  customDataSaving: boolean;
  error: string | null;
  /** Last failed write (create / update / delete / custom data): shown in the open dialog or as a toast. Not a load error. */
  mutationError: string | null;
  /** What is saved now, if somebody else has changed the profile while it was open here. */
  conflict: AdminSupplierProfileDetail | null;
  search: string | null;
}

export const initialAdminSupplierProfilesState: AdminSupplierProfilesState = {
  profiles: [],
  total: 0,
  page: 1,
  pageSize: PROFILE_PAGE_SIZE,
  loading: false,
  creating: false,
  updating: false,
  deleting: false,
  customDataSaving: false,
  error: null,
  mutationError: null,
  conflict: null,
  search: null,
};

function toOptionalString(value: string | null | undefined): string | undefined {
  return value ?? undefined;
}

function mapDetailToListItem(profile: {
  id: string;
  supplierNumber: string;
  firstName?: string | null;
  lastName?: string | null;
  company?: string | null;
  email?: string | null;
  country?: string | null;
  isComplete: boolean;
  createdAt: string;
  updatedAt: string;
}): AdminSupplierProfileListItem {
  return {
    id: profile.id,
    supplierNumber: profile.supplierNumber,
    firstName: toOptionalString(profile.firstName),
    lastName: toOptionalString(profile.lastName),
    company: toOptionalString(profile.company),
    email: toOptionalString(profile.email),
    country: toOptionalString(profile.country),
    isComplete: profile.isComplete,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export const adminSupplierProfilesReducer = createReducer(
  initialAdminSupplierProfilesState,
  on(loadAdminSupplierProfiles, (state, { search, page, pageSize, isQuiet }) => {
    const window = toPageWindow(page, pageSize ?? state.pageSize);

    return {
      ...state,
      loading: isQuiet ? state.loading : true,
      error: null,
      page: window.page,
      pageSize: window.pageSize,
      search: search?.trim() ? search.trim() : null,
    };
  }),
  on(loadAdminSupplierProfilesSuccess, (state, { profiles, total }) => ({
    ...state,
    profiles,
    total,
    loading: false,
    error: null,
  })),
  on(loadAdminSupplierProfilesFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error,
  })),
  on(createAdminSupplierProfile, (state) => ({ ...state, creating: true, mutationError: null })),
  on(createAdminSupplierProfileSuccess, (state, { profile }) => ({
    ...state,
    creating: false,
    profiles: [mapDetailToListItem(profile), ...state.profiles],
  })),
  on(createAdminSupplierProfileFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateAdminSupplierProfile, (state) => ({ ...state, updating: true, mutationError: null, conflict: null })),
  on(updateAdminSupplierProfileSuccess, (state, { profile }) => ({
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
            isComplete: profile.isComplete,
            updatedAt: profile.updatedAt,
          }
        : item,
    ),
  })),
  on(updateAdminSupplierProfileFailure, (state, { error }) => ({ ...state, updating: false, mutationError: error })),
  on(adminSupplierProfileConflict, (state, { current }) => ({
    ...state,
    updating: false,
    customDataSaving: false,
    conflict: current,
  })),
  on(deleteAdminSupplierProfile, (state) => ({ ...state, deleting: true, mutationError: null })),
  on(deleteAdminSupplierProfileSuccess, (state, { id }) => ({
    ...state,
    deleting: false,
    profiles: state.profiles.filter((profile) => profile.id !== id),
  })),
  on(deleteAdminSupplierProfileFailure, (state, { error }) => ({ ...state, deleting: false, mutationError: error })),
  on(saveAdminSupplierProfileCustomData, (state) => ({
    ...state,
    customDataSaving: true,
    mutationError: null,
    conflict: null,
  })),
  on(saveAdminSupplierProfileCustomDataSuccess, (state) => ({
    ...state,
    customDataSaving: false,
    mutationError: null,
  })),
  on(saveAdminSupplierProfileCustomDataFailure, (state, { error }) => ({
    ...state,
    customDataSaving: false,
    mutationError: error,
  })),
  on(clearAdminSupplierProfilesMutationError, (state) => ({
    ...state,
    mutationError: null,
    conflict: null,
  })),
);
