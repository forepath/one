import { createReducer, on } from '@ngrx/store';

import type { CustomerServiceListItem } from '../../types/customer-services.types';
import { updateDisplayNameSuccess } from '../service-detail/service-detail.actions';

import {
  clearCustomerServices,
  loadCustomerServices,
  loadCustomerServicesFailure,
  loadCustomerServicesSuccess,
} from './customer-services.actions';

export const CUSTOMER_SERVICES_FEATURE_KEY = 'customerServices';
/** Services the sidebar shows at a time. */
export const CUSTOMER_SERVICES_PAGE_SIZE = 5;

export interface CustomerServicesState {
  items: CustomerServiceListItem[];
  total: number;
  limit: number;
  offset: number;
  loading: boolean;
  /** A load finished at least once (success or failure) since the last clear. */
  loaded: boolean;
  error: string | null;
}

export const initialCustomerServicesState: CustomerServicesState = {
  items: [],
  total: 0,
  limit: CUSTOMER_SERVICES_PAGE_SIZE,
  offset: 0,
  loading: false,
  loaded: false,
  error: null,
};

export const customerServicesReducer = createReducer(
  initialCustomerServicesState,
  on(loadCustomerServices, (state) => ({ ...state, loading: true, error: null })),
  on(loadCustomerServicesSuccess, (state, { list }) => ({
    ...state,
    items: Array.isArray(list?.items) ? list.items : [],
    total: list?.total ?? 0,
    limit: list?.limit || CUSTOMER_SERVICES_PAGE_SIZE,
    offset: list?.offset ?? 0,
    loading: false,
    loaded: true,
  })),
  // Keeps the shown services: a failed refresh does not empty the sidebar.
  on(loadCustomerServicesFailure, (state, { error }) => ({ ...state, loading: false, loaded: true, error })),
  on(updateDisplayNameSuccess, (state, { itemId, displayName }) => ({
    ...state,
    items: state.items.map((item) =>
      item.itemId === itemId ? { ...item, displayName: displayName === item.defaultName ? null : displayName } : item,
    ),
  })),
  on(clearCustomerServices, () => initialCustomerServicesState),
);
