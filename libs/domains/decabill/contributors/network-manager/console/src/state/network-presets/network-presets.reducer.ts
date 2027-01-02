import { createReducer, on } from '@ngrx/store';

import type { NetworkPreset, NetworkPresetKind } from '../../types/network-presets.types';
import type { NetworkPresetChange, NetworkPresetFailure } from '../../types/network-state.types';

import {
  changeNetworkPreset,
  changeNetworkPresetFailure,
  changeNetworkPresetSuccess,
  clearNetworkPresets,
  dismissNetworkPresetOutcome,
  enterNetworkPresets,
  loadNetworkPresets,
  loadNetworkPresetsFailure,
  loadNetworkPresetsSuccess,
} from './network-presets.actions';

export interface NetworkPresetsState {
  /** Null while no preset page is open. */
  kind: NetworkPresetKind | null;
  adminMode: boolean;
  presets: NetworkPreset[];
  loading: boolean;
  error: string | null;
  /** The form is being saved. */
  saving: boolean;
  failure: NetworkPresetFailure | null;
  /** Kind of the last change that went through. */
  outcome: NetworkPresetChange['type'] | null;
}

export const initialNetworkPresetsState: NetworkPresetsState = {
  kind: null,
  adminMode: false,
  presets: [],
  loading: false,
  error: null,
  saving: false,
  failure: null,
  outcome: null,
};

const isSaving = (type: NetworkPresetChange['type']): boolean => type === 'create' || type === 'update';

export const networkPresetsReducer = createReducer(
  initialNetworkPresetsState,
  on(enterNetworkPresets, (_state, { kind, adminMode }) => ({ ...initialNetworkPresetsState, kind, adminMode })),
  on(clearNetworkPresets, () => initialNetworkPresetsState),
  on(loadNetworkPresets, (state, { silent }) => ({ ...state, loading: silent ? state.loading : true })),
  on(loadNetworkPresetsSuccess, (state, { presets }) => ({ ...state, presets, loading: false, error: null })),
  on(loadNetworkPresetsFailure, (state, { error, silent }) => ({
    ...state,
    loading: false,
    error: silent ? state.error : error,
  })),
  on(changeNetworkPreset, (state, { change }) => ({
    ...state,
    saving: state.saving || isSaving(change.type),
    failure: null,
    outcome: null,
  })),
  on(changeNetworkPresetSuccess, (state, { changeType }) => ({
    ...state,
    saving: isSaving(changeType) ? false : state.saving,
    outcome: changeType,
  })),
  on(changeNetworkPresetFailure, (state, { failure }) => ({
    ...state,
    saving: isSaving(failure.type) ? false : state.saving,
    failure,
  })),
  on(dismissNetworkPresetOutcome, (state) => ({ ...state, failure: null, outcome: null })),
);
