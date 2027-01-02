import type { AdminEmployeeProfileDetail, AdminEmployeeProfileListItem } from '@decabill/profiles-api';
import { createReducer, on } from '@ngrx/store';

import { PROFILE_PAGE_SIZE } from '../../constants/list-paging.constants';
import { toPageWindow } from '../../utils/list-paging.utils';

import {
  adminEmployeeProfileConflict,
  clearAdminEmployeeProfilesMutationError,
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

export interface AdminEmployeeProfilesState {
  profiles: AdminEmployeeProfileListItem[];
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
  conflict: AdminEmployeeProfileDetail | null;
  search: string | null;
}

export const initialAdminEmployeeProfilesState: AdminEmployeeProfilesState = {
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

/** List row of a detail response (the detail adds the number scope and custom data). */
function toListItem(profile: AdminEmployeeProfileDetail): AdminEmployeeProfileListItem {
  const item: Partial<AdminEmployeeProfileDetail> = { ...profile };

  delete item.numberScope;
  delete item.customData;

  return item as AdminEmployeeProfileListItem;
}

export const adminEmployeeProfilesReducer = createReducer(
  initialAdminEmployeeProfilesState,
  on(loadAdminEmployeeProfiles, (state, { search, page, pageSize, isQuiet }) => {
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
  on(loadAdminEmployeeProfilesSuccess, (state, { profiles, total }) => ({
    ...state,
    profiles,
    total,
    loading: false,
    error: null,
  })),
  on(loadAdminEmployeeProfilesFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error,
  })),
  on(createAdminEmployeeProfile, (state) => ({ ...state, creating: true, mutationError: null })),
  on(createAdminEmployeeProfileSuccess, (state, { profile }) => ({
    ...state,
    creating: false,
    profiles: [toListItem(profile), ...state.profiles],
  })),
  on(createAdminEmployeeProfileFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateAdminEmployeeProfile, (state) => ({ ...state, updating: true, mutationError: null, conflict: null })),
  on(updateAdminEmployeeProfileSuccess, (state, { profile }) => ({
    ...state,
    updating: false,
    profiles: state.profiles.map((item) => (item.id === profile.id ? toListItem(profile) : item)),
  })),
  on(updateAdminEmployeeProfileFailure, (state, { error }) => ({ ...state, updating: false, mutationError: error })),
  on(adminEmployeeProfileConflict, (state, { current }) => ({
    ...state,
    updating: false,
    customDataSaving: false,
    conflict: current,
  })),
  on(deleteAdminEmployeeProfile, (state) => ({ ...state, deleting: true, mutationError: null })),
  on(deleteAdminEmployeeProfileSuccess, (state, { id }) => ({
    ...state,
    deleting: false,
    profiles: state.profiles.filter((profile) => profile.id !== id),
  })),
  on(deleteAdminEmployeeProfileFailure, (state, { error }) => ({ ...state, deleting: false, mutationError: error })),
  on(saveAdminEmployeeProfileCustomData, (state) => ({
    ...state,
    customDataSaving: true,
    mutationError: null,
    conflict: null,
  })),
  on(saveAdminEmployeeProfileCustomDataSuccess, (state) => ({
    ...state,
    customDataSaving: false,
    mutationError: null,
  })),
  on(saveAdminEmployeeProfileCustomDataFailure, (state, { error }) => ({
    ...state,
    customDataSaving: false,
    mutationError: error,
  })),
  on(clearAdminEmployeeProfilesMutationError, (state) => ({
    ...state,
    mutationError: null,
    conflict: null,
  })),
);
