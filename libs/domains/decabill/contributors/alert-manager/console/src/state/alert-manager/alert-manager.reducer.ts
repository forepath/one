import { createReducer, on } from '@ngrx/store';

import { EMPTY_ALERT_LIST, INITIAL_ALERT_MANAGER_STATE } from '../../constants/alert-manager-initial-state.constants';
import type {
  AlertList,
  AlertListKind,
  AlertManagerState,
  AlertMutationOutcome,
} from '../../types/alert-manager-state.types';

import {
  clearAlertLists,
  clearAlertManager,
  clearAlertOutcome,
  enterAlertService,
  loadAlertList,
  loadAlertListFailure,
  loadAlertListSuccess,
  loadAlertOverview,
  loadAlertOverviewFailure,
  loadAlertOverviewSuccess,
  runAlertMutation,
  runAlertMutationFailure,
  runAlertMutationSuccess,
} from './alert-manager.actions';

function withList(
  state: AlertManagerState,
  kind: AlertListKind,
  change: Partial<AlertList<unknown>>,
): AlertManagerState {
  return {
    ...state,
    lists: { ...state.lists, [kind]: { ...state.lists[kind], ...change } } as AlertManagerState['lists'],
  };
}

/** Nobody waits for changes that ended after their view was closed. */
function withOutcome(state: AlertManagerState, outcome: AlertMutationOutcome): AlertManagerState {
  if (!state.pending.includes(outcome.requestId)) return state;

  return { ...state, pending: state.pending.filter((requestId) => requestId !== outcome.requestId), outcome };
}

export const alertManagerReducer = createReducer(
  INITIAL_ALERT_MANAGER_STATE,
  on(enterAlertService, (state, { service, adminMode }) => ({
    ...state,
    service,
    adminMode,
    overview: null,
    overviewError: null,
  })),
  on(loadAlertOverview, (state) => ({ ...state, isOverviewLoading: true })),
  on(loadAlertOverviewSuccess, (state, { overview }) => ({
    ...state,
    overview,
    isOverviewLoading: false,
    overviewError: null,
  })),
  on(loadAlertOverviewFailure, (state, { error }) => ({ ...state, isOverviewLoading: false, overviewError: error })),
  on(loadAlertList, (state, { request }) => withList(state, request.kind, { isLoading: true })),
  on(loadAlertListSuccess, (state, { kind, items, total }) =>
    withList(state, kind, { items, total, isLoading: false, error: null }),
  ),
  on(loadAlertListFailure, (state, { kind, error }) => withList(state, kind, { isLoading: false, error })),
  on(clearAlertLists, (state, { kinds }) =>
    kinds.reduce<AlertManagerState>((next, kind) => withList(next, kind, EMPTY_ALERT_LIST), state),
  ),
  on(runAlertMutation, (state, { requestId }) => ({ ...state, pending: [...state.pending, requestId] })),
  on(runAlertMutationSuccess, (state, { requestId, channel }) =>
    withOutcome(state, { requestId, channel, error: null }),
  ),
  on(runAlertMutationFailure, (state, { requestId, error }) => ({
    ...withOutcome(state, { requestId, error, channel: null }),
    // New rows put a switch back to what is stored.
    overview: state.overview && { ...state.overview, rules: state.overview.rules.map((rule) => ({ ...rule })) },
  })),
  on(clearAlertOutcome, (state, { requestId }) =>
    state.outcome?.requestId === requestId ? { ...state, outcome: null } : state,
  ),
  on(clearAlertManager, () => INITIAL_ALERT_MANAGER_STATE),
);
