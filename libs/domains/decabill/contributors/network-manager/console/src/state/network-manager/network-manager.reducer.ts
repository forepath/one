import { createReducer, on } from '@ngrx/store';

import type {
  NetworkChangeRequest,
  NetworkChangeResult,
  NetworkManagerOverview,
  NetworkManagerViewRef,
} from '../../types/network-manager.types';

import {
  applyNetworkChange,
  applyNetworkChangeFailure,
  applyNetworkChangeSuccess,
  clearNetworkChangeNotice,
  clearNetworkManager,
  enterNetworkManager,
  loadNetworkOverview,
  loadNetworkOverviewFailure,
  loadNetworkOverviewSuccess,
  runNetworkTooling,
  runNetworkToolingFailure,
  runNetworkToolingStarted,
  selectNetworkView,
} from './network-manager.actions';

export interface NetworkManagerState {
  subscriptionId: string | null;
  itemId: string | null;
  adminMode: boolean;
  overview: NetworkManagerOverview | null;
  /** Open entry of the left list (default: the firewall). */
  selected: NetworkManagerViewRef | null;
  loading: boolean;
  /** Load error (no overview). */
  error: string | null;
  /** Kind of the change being applied (one at a time). */
  pendingChange: NetworkChangeRequest['type'] | null;
  /** Install request in flight. */
  toolingRequested: boolean;
  /** Error of the last change or tooling request. */
  actionError: string | null;
  /** Outcome of the last change (rolled back / waiting for its rollback: shown as a notice). */
  lastChange: (NetworkChangeResult & { kind: NetworkChangeRequest['type'] }) | null;
}

export const initialNetworkManagerState: NetworkManagerState = {
  subscriptionId: null,
  itemId: null,
  adminMode: false,
  overview: null,
  selected: null,
  loading: false,
  error: null,
  pendingChange: null,
  toolingRequested: false,
  actionError: null,
  lastChange: null,
};

export const networkManagerReducer = createReducer(
  initialNetworkManagerState,
  on(enterNetworkManager, (_state, { subscriptionId, itemId, adminMode }) => ({
    ...initialNetworkManagerState,
    subscriptionId,
    itemId,
    adminMode: adminMode ?? false,
    selected: { type: 'firewall' as const },
  })),
  on(loadNetworkOverview, (state, { silent }) => ({
    ...state,
    loading: !silent || !state.overview,
    error: silent ? state.error : null,
  })),
  on(loadNetworkOverviewSuccess, (state, { overview }) => ({
    ...state,
    overview,
    loading: false,
    error: null,
    // A selected interface that disappeared falls back to the firewall.
    selected:
      state.selected?.type === 'interface' && !overview.interfaces.some((iface) => iface.name === state.selected?.id)
        ? { type: 'firewall' as const }
        : state.selected,
  })),
  on(loadNetworkOverviewFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(selectNetworkView, (state, { ref }) => ({ ...state, selected: ref })),
  on(runNetworkTooling, (state) => ({ ...state, toolingRequested: true, actionError: null })),
  on(runNetworkToolingStarted, (state) => ({
    ...state,
    toolingRequested: false,
    overview: state.overview ? { ...state.overview, toolingBusy: true } : state.overview,
  })),
  on(runNetworkToolingFailure, (state, { error }) => ({ ...state, toolingRequested: false, actionError: error })),
  on(applyNetworkChange, (state, { change }) => ({
    ...state,
    pendingChange: change.type,
    actionError: null,
    lastChange: null,
  })),
  on(applyNetworkChangeSuccess, (state, { result, kind }) => ({
    ...state,
    pendingChange: null,
    lastChange: { ...result, kind },
  })),
  on(applyNetworkChangeFailure, (state, { error }) => ({ ...state, pendingChange: null, actionError: error })),
  on(clearNetworkChangeNotice, (state) => ({ ...state, actionError: null, lastChange: null })),
  on(clearNetworkManager, () => initialNetworkManagerState),
);
