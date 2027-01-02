import { createReducer, on } from '@ngrx/store';

import type { NetworkIpsState, NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkIpsOutcome } from '../../types/network-state.types';

import {
  changeNetworkIps,
  changeNetworkIpsFailure,
  changeNetworkIpsSuccess,
  clearNetworkIps,
  dismissNetworkIpsOutcome,
  enterNetworkIps,
  loadNetworkIpsFailure,
  loadNetworkIpsSuccess,
} from './network-ips.actions';

export interface NetworkIpsFeatureState {
  ref: NetworkServiceRef | null;
  ips: NetworkIpsState | null;
  /** Load error (only shown while nothing is loaded). */
  error: string | null;
  /** A change is being sent. */
  busy: boolean;
  actionError: string | null;
  outcome: NetworkIpsOutcome | null;
}

export const initialNetworkIpsState: NetworkIpsFeatureState = {
  ref: null,
  ips: null,
  error: null,
  busy: false,
  actionError: null,
  outcome: null,
};

export const networkIpsReducer = createReducer(
  initialNetworkIpsState,
  on(enterNetworkIps, (_state, { ref }) => ({ ...initialNetworkIpsState, ref })),
  on(clearNetworkIps, () => initialNetworkIpsState),
  on(loadNetworkIpsSuccess, (state, { ips }) => ({ ...state, ips, error: null })),
  on(loadNetworkIpsFailure, (state, { error }) => ({ ...state, error })),
  on(changeNetworkIps, (state) => ({ ...state, busy: true, actionError: null, outcome: null })),
  on(changeNetworkIpsSuccess, (state, { outcome }) => ({ ...state, busy: false, outcome })),
  on(changeNetworkIpsFailure, (state, { error }) => ({ ...state, busy: false, actionError: error })),
  on(dismissNetworkIpsOutcome, (state) => ({ ...state, actionError: null, outcome: null })),
);
