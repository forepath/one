import { createFeatureSelector, createSelector } from '@ngrx/store';

import { UPDATE_MANAGER_FEATURE_KEY } from '../update-manager.constants';

import type { UpdateManagerState } from './update-manager.reducer';

export const selectUpdateManagerState = createFeatureSelector<UpdateManagerState>(UPDATE_MANAGER_FEATURE_KEY);

export const selectUpdateManagerSubscriptionId = createSelector(
  selectUpdateManagerState,
  (state) => state.subscriptionId,
);
export const selectUpdateManagerItemId = createSelector(selectUpdateManagerState, (state) => state.itemId);
export const selectUpdateManagerAdminMode = createSelector(selectUpdateManagerState, (state) => state.adminMode);
export const selectUpdateManagerOverview = createSelector(selectUpdateManagerState, (state) => state.overview);
export const selectUpdateManagerRuns = createSelector(selectUpdateManagerState, (state) => state.runs);
export const selectUpdateManagerHistory = createSelector(selectUpdateManagerState, (state) => state.history);
export const selectUpdateManagerSelected = createSelector(selectUpdateManagerState, (state) => state.selected);
export const selectUpdateManagerRunDetail = createSelector(selectUpdateManagerState, (state) => state.runDetail);
export const selectUpdateManagerLoadingOverview = createSelector(
  selectUpdateManagerState,
  (state) => state.loadingOverview,
);
export const selectUpdateManagerLoadingRuns = createSelector(selectUpdateManagerState, (state) => state.loadingRuns);
export const selectUpdateManagerLoadingHistory = createSelector(
  selectUpdateManagerState,
  (state) => state.loadingHistory,
);
export const selectUpdateManagerLoadingRunDetail = createSelector(
  selectUpdateManagerState,
  (state) => state.loadingRunDetail,
);
export const selectUpdateManagerPendingAction = createSelector(
  selectUpdateManagerState,
  (state) => state.pendingAction,
);
export const selectUpdateManagerActionError = createSelector(selectUpdateManagerState, (state) => state.actionError);
export const selectUpdateManagerRunDetailError = createSelector(
  selectUpdateManagerState,
  (state) => state.runDetailError,
);
export const selectUpdateManagerHistoryError = createSelector(selectUpdateManagerState, (state) => state.historyError);
export const selectUpdateManagerRebootScheduledAt = createSelector(
  selectUpdateManagerState,
  (state) => state.rebootScheduledAt,
);
export const selectUpdateManagerError = createSelector(selectUpdateManagerState, (state) => state.error);
/** The running task (from the list, else from the overview). */
export const selectUpdateManagerActiveRun = createSelector(
  selectUpdateManagerRuns,
  selectUpdateManagerOverview,
  (runs, overview) => runs.find((run) => run.status === 'running') ?? overview?.activeRun ?? null,
);
