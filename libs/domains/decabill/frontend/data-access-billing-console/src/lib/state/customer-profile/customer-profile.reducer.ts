import { createReducer, on } from '@ngrx/store';

import type { CustomerProfileResponse } from '../../types/billing.types';

import {
  clearCustomerProfile,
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
}

export const initialCustomerProfileState: CustomerProfileState = {
  profile: null,
  loading: false,
  loaded: false,
  updating: false,
  error: null,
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
  })),
  on(updateCustomerProfileSuccess, (state, { profile }) => ({
    ...state,
    profile,
    loaded: true,
    updating: false,
    error: null,
  })),
  on(updateCustomerProfileFailure, (state, { error }) => ({
    ...state,
    updating: false,
    error,
  })),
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
