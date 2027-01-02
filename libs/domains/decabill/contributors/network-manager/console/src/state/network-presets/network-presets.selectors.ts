import { createFeatureSelector, createSelector } from '@ngrx/store';

import { NETWORK_PRESETS_FEATURE_KEY } from '../../constants/network-manager.constants';

import type { NetworkPresetsState } from './network-presets.reducer';

export const selectNetworkPresetsState = createFeatureSelector<NetworkPresetsState>(NETWORK_PRESETS_FEATURE_KEY);

export const selectNetworkPresetsKind = createSelector(selectNetworkPresetsState, (state) => state.kind);
export const selectNetworkPresetsAdminMode = createSelector(selectNetworkPresetsState, (state) => state.adminMode);
export const selectNetworkPresets = createSelector(selectNetworkPresetsState, (state) => state.presets);
export const selectNetworkPresetsLoading = createSelector(selectNetworkPresetsState, (state) => state.loading);
export const selectNetworkPresetsError = createSelector(selectNetworkPresetsState, (state) => state.error);
export const selectNetworkPresetsSaving = createSelector(selectNetworkPresetsState, (state) => state.saving);
export const selectNetworkPresetsFailure = createSelector(selectNetworkPresetsState, (state) => state.failure);
export const selectNetworkPresetsOutcome = createSelector(selectNetworkPresetsState, (state) => state.outcome);
/**
 * A rollout is running. Admins see every customer: stopped for one, the rollout may go on for the others.
 */
export const selectNetworkRolloutRunning = createSelector(
  selectNetworkPresets,
  selectNetworkPresetsAdminMode,
  (presets, isAdmin) =>
    presets.some(
      ({ rolloutState, assignmentCounts }) =>
        rolloutState === 'running' || (isAdmin && rolloutState === 'halted' && assignmentCounts.pending > 0),
    ),
);
