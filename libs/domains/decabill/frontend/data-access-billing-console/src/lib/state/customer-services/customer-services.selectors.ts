import { createFeatureSelector, createSelector } from '@ngrx/store';

import { CUSTOMER_SERVICES_FEATURE_KEY, type CustomerServicesState } from './customer-services.reducer';

export const selectCustomerServicesState = createFeatureSelector<CustomerServicesState>(CUSTOMER_SERVICES_FEATURE_KEY);
export const selectCustomerServices = createSelector(selectCustomerServicesState, (state) => state.items);
export const selectCustomerServicesLoaded = createSelector(selectCustomerServicesState, (state) => state.loaded);
export const selectCustomerServicesPage = createSelector(selectCustomerServicesState, (state) => ({
  page: Math.floor(state.offset / state.limit) + 1,
  pageCount: Math.max(1, Math.ceil(state.total / state.limit)),
}));
