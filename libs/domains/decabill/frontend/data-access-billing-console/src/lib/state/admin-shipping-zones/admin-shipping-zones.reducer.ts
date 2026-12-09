import { createReducer, on } from '@ngrx/store';

import type { ShippingZone } from '../../types/shipping.types';

import {
  createAdminShippingZone,
  createAdminShippingZoneFailure,
  createAdminShippingZoneSuccess,
  deleteAdminShippingZone,
  deleteAdminShippingZoneFailure,
  deleteAdminShippingZoneSuccess,
  loadAdminShippingZones,
  loadAdminShippingZonesFailure,
  loadAdminShippingZonesSuccess,
  updateAdminShippingZone,
  updateAdminShippingZoneFailure,
  updateAdminShippingZoneSuccess,
} from './admin-shipping-zones.actions';

export interface AdminShippingZonesState {
  /** All zones (no paging: a tenant has a handful), sorted by position and name. */
  zones: ShippingZone[];
  loaded: boolean;
  loading: boolean;
  /** Create, update or delete in flight. */
  saving: boolean;
  /** Load error (list). */
  error: string | null;
  /** Error of the last create / update / delete (modal, confirm). */
  saveError: string | null;
}

export const initialAdminShippingZonesState: AdminShippingZonesState = {
  zones: [],
  loaded: false,
  loading: false,
  saving: false,
  error: null,
  saveError: null,
};

/** Same order as the API: position, then name. */
export function sortShippingZones(zones: readonly ShippingZone[]): ShippingZone[] {
  return [...zones].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export const adminShippingZonesReducer = createReducer(
  initialAdminShippingZonesState,
  on(loadAdminShippingZones, (state) => ({ ...state, loading: true, error: null })),
  on(loadAdminShippingZonesSuccess, (state, { zones }) => ({
    ...state,
    zones: sortShippingZones(zones),
    loaded: true,
    loading: false,
    error: null,
  })),
  on(loadAdminShippingZonesFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(createAdminShippingZone, updateAdminShippingZone, deleteAdminShippingZone, (state) => ({
    ...state,
    saving: true,
    saveError: null,
  })),
  on(createAdminShippingZoneSuccess, (state, { zone }) => ({
    ...state,
    saving: false,
    zones: sortShippingZones([...state.zones, zone]),
  })),
  on(updateAdminShippingZoneSuccess, (state, { zone }) => ({
    ...state,
    saving: false,
    zones: sortShippingZones(state.zones.map((item) => (item.id === zone.id ? zone : item))),
  })),
  on(deleteAdminShippingZoneSuccess, (state, { id }) => ({
    ...state,
    saving: false,
    zones: state.zones.filter((item) => item.id !== id),
  })),
  on(
    createAdminShippingZoneFailure,
    updateAdminShippingZoneFailure,
    deleteAdminShippingZoneFailure,
    (state, { error }) => ({ ...state, saving: false, saveError: error }),
  ),
);
