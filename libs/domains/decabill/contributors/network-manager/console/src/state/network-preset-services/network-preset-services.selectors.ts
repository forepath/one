import { createFeatureSelector, createSelector } from '@ngrx/store';

import { NETWORK_PRESET_SERVICES_FEATURE_KEY } from '../../constants/network-manager.constants';

import type { NetworkPresetServicesState } from './network-preset-services.reducer';

export const selectNetworkPresetServicesState = createFeatureSelector<NetworkPresetServicesState>(
  NETWORK_PRESET_SERVICES_FEATURE_KEY,
);

export const selectNetworkOpenPreset = createSelector(selectNetworkPresetServicesState, (state) => state.preset);
export const selectNetworkPresetServicesUserId = createSelector(
  selectNetworkPresetServicesState,
  (state) => state.userId,
);
export const selectNetworkPresetServicesBusy = createSelector(selectNetworkPresetServicesState, (state) => state.busy);
export const selectNetworkPresetServicesError = createSelector(
  selectNetworkPresetServicesState,
  (state) => state.error,
);
export const selectNetworkPresetServicesOutcome = createSelector(
  selectNetworkPresetServicesState,
  (state) => state.outcome,
);
/** Services without the preset. */
export const selectNetworkAssignableServices = createSelector(
  selectNetworkPresetServicesState,
  ({ services, presetId }) => services.filter((entry) => !presetId || !entry.presetIds.includes(presetId)),
);
/** Provided presets fit every customer: admins choose whose services to add. */
export const selectNetworkChoosesCustomer = createSelector(
  selectNetworkPresetServicesState,
  ({ adminMode, preset }) => adminMode && preset !== null && preset.userId === null,
);
export const selectNetworkCanResumeRollout = createSelector(
  selectNetworkOpenPreset,
  (preset) => preset?.rolloutState === 'halted' || !!preset?.assignments.some((row) => row.state === 'failed'),
);
/** Services still wait for the preset, and the dialog is open to see it. */
export const selectNetworkFollowsRollout = createSelector(
  selectNetworkPresetServicesState,
  ({ isOpen, busy, adminMode, preset }) =>
    isOpen &&
    !busy &&
    (adminMode || preset?.rolloutState !== 'halted') &&
    !!preset?.assignments.some((row) => row.state === 'pending'),
);
