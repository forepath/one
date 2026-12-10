import { createReducer, on } from '@ngrx/store';

import type { EmployeeProfileResponse } from '../../types/employees.types';

import {
  clearEmployeeProfile,
  loadEmployeeProfile,
  loadEmployeeProfileFailure,
  loadEmployeeProfileSuccess,
} from './employee-profile.actions';

export const EMPLOYEE_PROFILE_FEATURE_KEY = 'employeeProfile';

export interface EmployeeProfileState {
  profile: EmployeeProfileResponse | null;
  loading: boolean;
  error: string | null;
}

export const initialEmployeeProfileState: EmployeeProfileState = {
  profile: null,
  loading: false,
  error: null,
};

export const employeeProfileReducer = createReducer(
  initialEmployeeProfileState,
  on(loadEmployeeProfile, (state) => ({ ...state, loading: true, error: null })),
  on(loadEmployeeProfileSuccess, (state, { profile }) => ({ ...state, profile, loading: false, error: null })),
  // A failed load (e.g. role lost meanwhile) never shows a stale number.
  on(loadEmployeeProfileFailure, (state, { error }) => ({ ...state, profile: null, loading: false, error })),
  on(clearEmployeeProfile, () => initialEmployeeProfileState),
);
