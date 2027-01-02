import { createReducer, on } from '@ngrx/store';

import type { NetworkPresetDetail, NetworkPresetService } from '../../types/network-presets.types';
import type { NetworkPresetServicesOutcome } from '../../types/network-state.types';

import {
  assignNetworkPreset,
  changeNetworkPresetServicesFailure,
  changeNetworkPresetServicesSuccess,
  chooseNetworkPresetCustomer,
  closeNetworkPresetServices,
  dismissNetworkPresetServicesOutcome,
  loadNetworkPresetChoiceSuccess,
  loadNetworkPresetServicesFailure,
  loadNetworkPresetServicesSuccess,
  openNetworkPresetServices,
  resumeNetworkPresetRollout,
} from './network-preset-services.actions';

export interface NetworkPresetServicesState {
  isOpen: boolean;
  presetId: string | null;
  adminMode: boolean;
  preset: NetworkPresetDetail | null;
  /** Services that the preset can be applied to. */
  services: NetworkPresetService[];
  /** Customer that an admin has chosen for a provided preset. */
  userId: string;
  busy: boolean;
  error: string | null;
  outcome: NetworkPresetServicesOutcome | null;
}

export const initialNetworkPresetServicesState: NetworkPresetServicesState = {
  isOpen: false,
  presetId: null,
  adminMode: false,
  preset: null,
  services: [],
  userId: '',
  busy: false,
  error: null,
  outcome: null,
};

export const networkPresetServicesReducer = createReducer(
  initialNetworkPresetServicesState,
  on(openNetworkPresetServices, (_state, { presetId, adminMode }) => ({
    ...initialNetworkPresetServicesState,
    isOpen: true,
    presetId,
    adminMode,
  })),
  // What it showed stays until it is opened again, so nothing jumps while the dialog fades out.
  on(closeNetworkPresetServices, (state) => ({ ...state, isOpen: false, busy: false })),
  on(loadNetworkPresetServicesSuccess, (state, { preset }) => ({ ...state, preset })),
  on(loadNetworkPresetServicesFailure, (state, { error }) => ({ ...state, error })),
  on(chooseNetworkPresetCustomer, (state, { userId }) => ({ ...state, userId, services: [] })),
  on(loadNetworkPresetChoiceSuccess, (state, { services }) => ({ ...state, services })),
  on(assignNetworkPreset, resumeNetworkPresetRollout, (state) => ({
    ...state,
    busy: true,
    error: null,
    outcome: null,
  })),
  on(changeNetworkPresetServicesSuccess, (state, { outcome }) => ({ ...state, busy: false, outcome })),
  on(changeNetworkPresetServicesFailure, (state, { error }) => ({ ...state, busy: false, error })),
  on(dismissNetworkPresetServicesOutcome, (state) => ({ ...state, outcome: null })),
);
