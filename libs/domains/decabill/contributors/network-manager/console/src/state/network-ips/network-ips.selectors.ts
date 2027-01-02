import { createFeatureSelector, createSelector } from '@ngrx/store';

import { NETWORK_IPS_FEATURE_KEY } from '../../constants/network-manager.constants';

import type { NetworkIpsFeatureState } from './network-ips.reducer';

export const selectNetworkIpsState = createFeatureSelector<NetworkIpsFeatureState>(NETWORK_IPS_FEATURE_KEY);

export const selectNetworkIpsRef = createSelector(selectNetworkIpsState, (state) => state.ref);
export const selectNetworkIps = createSelector(selectNetworkIpsState, (state) => state.ips);
export const selectNetworkIpsError = createSelector(selectNetworkIpsState, (state) => state.error);
export const selectNetworkIpsBusy = createSelector(selectNetworkIpsState, (state) => state.busy);
export const selectNetworkIpsActionError = createSelector(selectNetworkIpsState, (state) => state.actionError);
export const selectNetworkIpsOutcome = createSelector(selectNetworkIpsState, (state) => state.outcome);
/** It is being set up or removed: nothing can be changed, and the state is read again on its own. */
export const selectNetworkIpsTransitional = createSelector(
  selectNetworkIps,
  (ips) => ips?.status === 'installing' || ips?.status === 'removing',
);
