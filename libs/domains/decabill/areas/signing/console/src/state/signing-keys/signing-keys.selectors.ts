import { createFeatureSelector, createSelector } from '@ngrx/store';

import { SIGNING_KEYS_STATE, type SigningKeysState } from './signing-keys.reducer';

const selectState = createFeatureSelector<SigningKeysState>(SIGNING_KEYS_STATE);

export const selectSigningKeysQuery = createSelector(selectState, ({ query }) => query);
export const selectSigningKeys = createSelector(selectState, ({ keys }) => keys);
export const selectSigningKeysTotal = createSelector(selectState, ({ total }) => total);
export const selectIsLoadingSigningKeys = createSelector(selectState, ({ isLoading }) => isLoading);
export const selectIsRotating = createSelector(selectState, ({ isRotating }) => isRotating);
export const selectIsDownloadingRoots = createSelector(selectState, ({ isDownloadingRoots }) => isDownloadingRoots);
export const selectSigningKeysError = createSelector(selectState, ({ error }) => error);
