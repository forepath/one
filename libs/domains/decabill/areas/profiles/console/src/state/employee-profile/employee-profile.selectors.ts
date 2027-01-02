import { createFeatureSelector, createSelector } from '@ngrx/store';

import { EMPLOYEE_PROFILE_FEATURE_KEY, type EmployeeProfileState } from './employee-profile.reducer';

export const selectEmployeeProfileState = createFeatureSelector<EmployeeProfileState>(EMPLOYEE_PROFILE_FEATURE_KEY);

export const selectEmployeeProfile = createSelector(selectEmployeeProfileState, (state) => state.profile);

/** Trimmed employee number of the own profile, or null. */
export const selectEmployeeNumber = createSelector(
  selectEmployeeProfile,
  (profile) => profile?.employeeNumber?.trim() || null,
);

export const selectEmployeeProfileLoading = createSelector(selectEmployeeProfileState, (state) => state.loading);
