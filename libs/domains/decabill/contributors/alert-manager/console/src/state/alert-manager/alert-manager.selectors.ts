import { createFeatureSelector, createSelector, type MemoizedSelector } from '@ngrx/store';

import { ALERT_MANAGER_KEY } from '../../constants/alert-manager.constants';
import type { AlertListKind, AlertLists, AlertManagerState } from '../../types/alert-manager-state.types';

export const selectAlertManagerState = createFeatureSelector<AlertManagerState>(ALERT_MANAGER_KEY);

export const selectAlertOverview = createSelector(selectAlertManagerState, (state) => state.overview);
export const selectAlertOverviewLoading = createSelector(selectAlertManagerState, (state) => state.isOverviewLoading);
export const selectAlertOverviewError = createSelector(selectAlertManagerState, (state) => state.overviewError);
export const selectAlertOutcome = createSelector(selectAlertManagerState, (state) => state.outcome);

export const selectAlertList = <Kind extends AlertListKind>(kind: Kind): MemoizedSelector<object, AlertLists[Kind]> =>
  createSelector(selectAlertManagerState, (state) => state.lists[kind]);
