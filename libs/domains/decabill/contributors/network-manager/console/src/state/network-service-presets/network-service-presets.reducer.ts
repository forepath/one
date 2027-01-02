import { createReducer, on } from '@ngrx/store';

import type { NetworkPresetKind, NetworkServicePresets, NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkServicePresetOutcome } from '../../types/network-state.types';

import {
  changeNetworkServicePreset,
  changeNetworkServicePresetFailure,
  changeNetworkServicePresetSuccess,
  clearNetworkServicePresets,
  dismissNetworkServicePresetOutcome,
  enterNetworkServicePresets,
  loadNetworkServicePresets,
  loadNetworkServicePresetsFailure,
  loadNetworkServicePresetsSuccess,
} from './network-service-presets.actions';

export interface NetworkServicePresetsState {
  ref: NetworkServiceRef | null;
  kind: NetworkPresetKind;
  data: NetworkServicePresets | null;
  loading: boolean;
  error: string | null;
  /** A change is being sent. */
  busy: boolean;
  actionError: string | null;
  outcome: NetworkServicePresetOutcome | null;
}

export const initialNetworkServicePresetsState: NetworkServicePresetsState = {
  ref: null,
  kind: 'firewall',
  data: null,
  loading: false,
  error: null,
  busy: false,
  actionError: null,
  outcome: null,
};

export const networkServicePresetsReducer = createReducer(
  initialNetworkServicePresetsState,
  on(enterNetworkServicePresets, (_state, { ref, kind }) => ({ ...initialNetworkServicePresetsState, ref, kind })),
  on(clearNetworkServicePresets, () => initialNetworkServicePresetsState),
  on(loadNetworkServicePresets, (state, { silent }) => ({ ...state, loading: !silent })),
  on(loadNetworkServicePresetsSuccess, (state, { data }) => ({ ...state, data, loading: false, error: null })),
  on(loadNetworkServicePresetsFailure, (state, { error, silent }) => ({
    ...state,
    loading: false,
    error: silent ? state.error : error,
  })),
  on(changeNetworkServicePreset, (state) => ({ ...state, busy: true, actionError: null, outcome: null })),
  on(changeNetworkServicePresetSuccess, (state, { outcome }) => ({ ...state, busy: false, outcome })),
  on(changeNetworkServicePresetFailure, (state, { error }) => ({ ...state, busy: false, actionError: error })),
  on(dismissNetworkServicePresetOutcome, (state) => ({ ...state, actionError: null, outcome: null })),
);
