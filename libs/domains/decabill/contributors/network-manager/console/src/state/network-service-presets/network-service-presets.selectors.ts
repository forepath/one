import { createFeatureSelector, createSelector } from '@ngrx/store';

import { NETWORK_SERVICE_PRESETS_FEATURE_KEY } from '../../constants/network-manager.constants';

import type { NetworkServicePresetsState } from './network-service-presets.reducer';

export const selectNetworkServicePresetsState = createFeatureSelector<NetworkServicePresetsState>(
  NETWORK_SERVICE_PRESETS_FEATURE_KEY,
);

export const selectNetworkServicePresetsRef = createSelector(selectNetworkServicePresetsState, (state) => state.ref);
export const selectNetworkServicePresetsKind = createSelector(selectNetworkServicePresetsState, (state) => state.kind);
export const selectNetworkServicePresetsLoading = createSelector(
  selectNetworkServicePresetsState,
  (state) => state.loading,
);
export const selectNetworkServicePresetsError = createSelector(
  selectNetworkServicePresetsState,
  (state) => state.error,
);
export const selectNetworkServicePresetsBusy = createSelector(selectNetworkServicePresetsState, (state) => state.busy);
export const selectNetworkServicePresetsActionError = createSelector(
  selectNetworkServicePresetsState,
  (state) => state.actionError,
);
export const selectNetworkServicePresetsOutcome = createSelector(
  selectNetworkServicePresetsState,
  (state) => state.outcome,
);
/** Presets of the kind that is open. */
export const selectNetworkAssignedPresets = createSelector(selectNetworkServicePresetsState, ({ data, kind }) =>
  (data?.assigned ?? []).filter((preset) => preset.kind === kind),
);
export const selectNetworkAvailablePresets = createSelector(selectNetworkServicePresetsState, ({ data, kind }) =>
  (data?.available ?? []).filter((preset) => preset.kind === kind),
);
/** A service has one IDS / IPS preset at most. */
export const selectNetworkCanAddPreset = createSelector(
  selectNetworkAssignedPresets,
  selectNetworkAvailablePresets,
  selectNetworkServicePresetsKind,
  (assigned, available, kind) => available.length > 0 && (kind === 'firewall' || assigned.length === 0),
);
export const selectNetworkPresetPending = createSelector(selectNetworkAssignedPresets, (assigned) =>
  assigned.some((preset) => preset.state === 'pending'),
);
