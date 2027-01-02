import type { ListSigningKeysParams, SigningKeyResponse } from '@decabill/signing-api';
import { createReducer, on } from '@ngrx/store';

import { SigningKeysActions } from './signing-keys.actions';

export const SIGNING_KEYS_STATE = 'signingKeys';

export interface SigningKeysState {
  query: ListSigningKeysParams;
  keys: SigningKeyResponse[];
  total: number;
  isLoading: boolean;
  isRotating: boolean;
  isDownloadingRoots: boolean;
  error: string | null;
}

export const INITIAL_SIGNING_KEYS_STATE: SigningKeysState = {
  query: {},
  keys: [],
  total: 0,
  isLoading: false,
  isRotating: false,
  isDownloadingRoots: false,
  error: null,
};

export const signingKeysReducer = createReducer(
  INITIAL_SIGNING_KEYS_STATE,
  on(SigningKeysActions.loadKeys, (state, { query }) => ({ ...state, query, isLoading: true })),
  on(SigningKeysActions.loadKeysSuccess, (state, { page }) => ({
    ...state,
    keys: page.items,
    total: page.total,
    isLoading: false,
    error: null,
  })),
  on(SigningKeysActions.loadKeysFailure, (state, { error }) => ({ ...state, isLoading: false, error })),
  on(SigningKeysActions.rotatePlatformKey, (state) => ({ ...state, isRotating: true })),
  on(SigningKeysActions.rotatePlatformKeySuccess, SigningKeysActions.rotatePlatformKeyFailure, (state) => ({
    ...state,
    isRotating: false,
  })),
  on(SigningKeysActions.downloadRootCertificates, (state) => ({ ...state, isDownloadingRoots: true })),
  on(
    SigningKeysActions.downloadRootCertificatesSuccess,
    SigningKeysActions.downloadRootCertificatesFailure,
    (state) => ({ ...state, isDownloadingRoots: false }),
  ),
);
