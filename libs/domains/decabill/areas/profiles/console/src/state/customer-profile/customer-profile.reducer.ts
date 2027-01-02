import type { CustomerProfileResponse } from '@decabill/profiles-api';
import { createReducer, on } from '@ngrx/store';

import {
  clearCustomerProfile,
  clearCustomerProfileRefusal,
  customerProfileConflict,
  disableAutoBilling,
  disableAutoBillingFailure,
  disableAutoBillingSuccess,
  enableAutoBilling,
  enableAutoBillingFailure,
  enableAutoBillingSuccess,
  loadCustomerProfile,
  loadCustomerProfileFailure,
  loadCustomerProfileSuccess,
  setupAutoBilling,
  setupAutoBillingFailure,
  setupAutoBillingSuccess,
  updateCustomerProfile,
  updateCustomerProfileFailure,
  updateCustomerProfileSuccess,
} from './customer-profile.actions';

export interface CustomerProfileState {
  profile: CustomerProfileResponse | null;
  loading: boolean;
  /**
   * A load has completed (successfully or not) since the store was created / cleared. Lets forms that open before
   * the first load (deep links such as `?profile=true`) wait for the profile instead of taking the initial empty state.
   */
  loaded: boolean;
  updating: boolean;
  error: string | null;
  /** What is saved now, if somebody else has changed the profile while it was open here. */
  conflict: CustomerProfileResponse | null;
  /** Version of a profile that was saved without its new currency. */
  savedVersion: string | null;
}

export const initialCustomerProfileState: CustomerProfileState = {
  profile: null,
  loading: false,
  loaded: false,
  updating: false,
  error: null,
  conflict: null,
  savedVersion: null,
};

export const customerProfileReducer = createReducer(
  initialCustomerProfileState,
  on(loadCustomerProfile, (state) => ({
    ...state,
    loading: true,
    error: null,
  })),
  on(loadCustomerProfileSuccess, (state, { profile }) => ({
    ...state,
    profile,
    loading: false,
    loaded: true,
    error: null,
  })),
  on(loadCustomerProfileFailure, (state, { error }) => ({
    ...state,
    loading: false,
    loaded: true,
    error,
  })),
  on(updateCustomerProfile, (state) => ({
    ...state,
    updating: true,
    error: null,
    conflict: null,
  })),
  on(updateCustomerProfileSuccess, (state, { profile }) => ({
    ...state,
    profile,
    loaded: true,
    updating: false,
    error: null,
  })),
  on(updateCustomerProfileFailure, (state, { error, savedVersion }) => ({
    ...state,
    updating: false,
    error,
    savedVersion: savedVersion ?? state.savedVersion,
  })),
  on(customerProfileConflict, (state, { current }) => ({ ...state, updating: false, conflict: current })),
  on(clearCustomerProfileRefusal, (state) => ({ ...state, error: null, conflict: null, savedVersion: null })),
  on(setupAutoBilling, enableAutoBilling, disableAutoBilling, (state) => ({
    ...state,
    updating: true,
    error: null,
  })),
  on(setupAutoBillingSuccess, (state) => ({
    ...state,
    updating: false,
    error: null,
  })),
  on(enableAutoBillingSuccess, disableAutoBillingSuccess, (state, { profile }) => ({
    ...state,
    profile,
    updating: false,
    error: null,
  })),
  on(setupAutoBillingFailure, enableAutoBillingFailure, disableAutoBillingFailure, (state, { error }) => ({
    ...state,
    updating: false,
    error,
  })),
  on(clearCustomerProfile, () => initialCustomerProfileState),
);
