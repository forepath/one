import { createFeatureSelector, createSelector } from '@ngrx/store';

import { CONTAINER_MANAGER_FEATURE_KEY } from '../../constants/container-manager.constants';

import type { ContainerManagerState } from './container-manager.reducer';

export const selectContainerManagerState = createFeatureSelector<ContainerManagerState>(CONTAINER_MANAGER_FEATURE_KEY);

export const selectContainerManagerSubscriptionId = createSelector(
  selectContainerManagerState,
  (state) => state.subscriptionId,
);
export const selectContainerManagerItemId = createSelector(selectContainerManagerState, (state) => state.itemId);
export const selectContainerManagerAdminMode = createSelector(selectContainerManagerState, (state) => state.adminMode);
export const selectContainerManagerResources = createSelector(selectContainerManagerState, (state) => state.resources);
export const selectContainerManagerSelected = createSelector(selectContainerManagerState, (state) => state.selected);
/** Id of the selected container (charts and logs follow it); null when another resource type is open. */
export const selectContainerManagerSelectedContainerId = createSelector(selectContainerManagerSelected, (selected) =>
  selected?.type === 'container' ? selected.id : null,
);
export const selectContainerManagerStatsHistoryPoints = createSelector(
  selectContainerManagerState,
  (state) => state.statsHistoryPoints,
);
export const selectContainerManagerStatsHistoryRange = createSelector(
  selectContainerManagerState,
  (state) => state.statsHistoryRange,
);
export const selectContainerManagerLogLines = createSelector(selectContainerManagerState, (state) => state.logLines);
export const selectContainerManagerLogsCollectedAt = createSelector(
  selectContainerManagerState,
  (state) => state.logsCollectedAt,
);
export const selectContainerManagerLogsTruncated = createSelector(
  selectContainerManagerState,
  (state) => state.logsTruncated,
);
export const selectContainerManagerLoadingResources = createSelector(
  selectContainerManagerState,
  (state) => state.loadingResources,
);
export const selectContainerManagerLoadingStatsHistory = createSelector(
  selectContainerManagerState,
  (state) => state.loadingStatsHistory,
);
export const selectContainerManagerLoadingLogs = createSelector(
  selectContainerManagerState,
  (state) => state.loadingLogs,
);
export const selectContainerManagerPendingAction = createSelector(
  selectContainerManagerState,
  (state) => state.pendingAction,
);
export const selectContainerManagerActionError = createSelector(
  selectContainerManagerState,
  (state) => state.actionError,
);
export const selectContainerManagerComposeEditor = createSelector(
  selectContainerManagerState,
  (state) => state.composeEditor,
);
export const selectContainerManagerDockerMissing = createSelector(
  selectContainerManagerState,
  (state) => state.dockerMissing,
);
export const selectContainerManagerError = createSelector(selectContainerManagerState, (state) => state.error);
