import { createFeatureSelector, createSelector } from '@ngrx/store';

import { NETWORK_MANAGER_FEATURE_KEY } from '../../constants/network-manager.constants';

import type { NetworkManagerState } from './network-manager.reducer';

export const selectNetworkManagerState = createFeatureSelector<NetworkManagerState>(NETWORK_MANAGER_FEATURE_KEY);

export const selectNetworkManagerSubscriptionId = createSelector(
  selectNetworkManagerState,
  (state) => state.subscriptionId,
);
export const selectNetworkManagerItemId = createSelector(selectNetworkManagerState, (state) => state.itemId);
export const selectNetworkManagerAdminMode = createSelector(selectNetworkManagerState, (state) => state.adminMode);
export const selectNetworkManagerOverview = createSelector(selectNetworkManagerState, (state) => state.overview);
export const selectNetworkManagerSelected = createSelector(selectNetworkManagerState, (state) => state.selected);
export const selectNetworkManagerLoading = createSelector(selectNetworkManagerState, (state) => state.loading);
export const selectNetworkManagerError = createSelector(selectNetworkManagerState, (state) => state.error);
export const selectNetworkManagerPendingChange = createSelector(
  selectNetworkManagerState,
  (state) => state.pendingChange,
);
export const selectNetworkManagerToolingRequested = createSelector(
  selectNetworkManagerState,
  (state) => state.toolingRequested,
);
export const selectNetworkManagerActionError = createSelector(selectNetworkManagerState, (state) => state.actionError);
export const selectNetworkManagerLastChange = createSelector(selectNetworkManagerState, (state) => state.lastChange);
/** Writes are possible: tooling installed, not read-only, nothing running. */
export const selectNetworkManagerWritable = createSelector(
  selectNetworkManagerOverview,
  (overview) => !!overview && overview.toolingInstalled && !overview.readOnly && !overview.toolingBusy,
);
/** A change is being applied. The server takes one at a time. */
export const selectNetworkManagerBusy = createSelector(
  selectNetworkManagerPendingChange,
  (pendingChange) => pendingChange !== null,
);
/** The list stays alone while the tooling is missing or being installed. */
export const selectNetworkManagerToolingMissing = createSelector(
  selectNetworkManagerOverview,
  (overview) => !!overview && (!overview.toolingInstalled || overview.toolingBusy),
);
export const selectNetworkManagerInterface = createSelector(
  selectNetworkManagerSelected,
  selectNetworkManagerOverview,
  (selected, overview) =>
    selected?.type === 'interface' ? (overview?.interfaces.find((iface) => iface.name === selected.id) ?? null) : null,
);
