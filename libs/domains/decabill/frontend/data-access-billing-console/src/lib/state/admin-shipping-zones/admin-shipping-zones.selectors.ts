import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { AdminShippingZonesState } from './admin-shipping-zones.reducer';

export const ADMIN_SHIPPING_ZONES_FEATURE_KEY = 'adminShippingZones';

export const selectAdminShippingZonesState = createFeatureSelector<AdminShippingZonesState>(
  ADMIN_SHIPPING_ZONES_FEATURE_KEY,
);

export const selectAdminShippingZones = createSelector(selectAdminShippingZonesState, (state) => state.zones);
export const selectAdminShippingZonesLoaded = createSelector(selectAdminShippingZonesState, (state) => state.loaded);
export const selectAdminShippingZonesLoading = createSelector(selectAdminShippingZonesState, (state) => state.loading);
export const selectAdminShippingZonesSaving = createSelector(selectAdminShippingZonesState, (state) => state.saving);
export const selectAdminShippingZonesError = createSelector(selectAdminShippingZonesState, (state) => state.error);
export const selectAdminShippingZonesSaveError = createSelector(
  selectAdminShippingZonesState,
  (state) => state.saveError,
);
