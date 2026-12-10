import { createReducer, on } from '@ngrx/store';

import { BILLING_LIST_PAGE_SIZE, billingPageWindow } from '../../constants/list-paging.constants';
import type { AdminEmployeeProfileDetail, AdminEmployeeProfileListItem } from '../../types/employees.types';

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
  search: string | null;
}

export const initialAdminEmployeeProfilesState: AdminEmployeeProfilesState = {
  profiles: [],
  total: 0,
  page: 1,
  pageSize: BILLING_LIST_PAGE_SIZE,
  loading: false,
  creating: false,
  updating: false,
  deleting: false,
  customDataSaving: false,
  error: null,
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
  on(loadAdminEmployeeProfiles, (state, { search, page, pageSize }) => {
    const window = billingPageWindow(page, pageSize ?? state.pageSize);

    return {
      ...state,
      loading: true,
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
  on(createAdminEmployeeProfile, (state) => ({ ...state, creating: true, error: null })),
  on(createAdminEmployeeProfileSuccess, (state, { profile }) => ({
    ...state,
    creating: false,
    profiles: [toListItem(profile), ...state.profiles],
  })),
  on(createAdminEmployeeProfileFailure, (state, { error }) => ({ ...state, creating: false, error })),
  on(updateAdminEmployeeProfile, (state) => ({ ...state, updating: true, error: null })),
  on(updateAdminEmployeeProfileSuccess, (state, { profile }) => ({
    ...state,
    updating: false,
    profiles: state.profiles.map((item) => (item.id === profile.id ? toListItem(profile) : item)),
  })),
  on(updateAdminEmployeeProfileFailure, (state, { error }) => ({ ...state, updating: false, error })),
  on(deleteAdminEmployeeProfile, (state) => ({ ...state, deleting: true, error: null })),
  on(deleteAdminEmployeeProfileSuccess, (state, { id }) => ({
    ...state,
    deleting: false,
    profiles: state.profiles.filter((profile) => profile.id !== id),
  })),
  on(deleteAdminEmployeeProfileFailure, (state, { error }) => ({ ...state, deleting: false, error })),
  on(saveAdminEmployeeProfileCustomData, (state) => ({
    ...state,
    customDataSaving: true,
    error: null,
  })),
  on(saveAdminEmployeeProfileCustomDataSuccess, (state) => ({
    ...state,
    customDataSaving: false,
    error: null,
  })),
  on(saveAdminEmployeeProfileCustomDataFailure, (state, { error }) => ({
    ...state,
    customDataSaving: false,
    error,
  })),
);
