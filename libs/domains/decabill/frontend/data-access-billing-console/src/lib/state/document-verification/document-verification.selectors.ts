import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { DocumentVerificationState } from './document-verification.reducer';

export const selectDocumentVerificationState = createFeatureSelector<DocumentVerificationState>('documentVerification');

export const selectDocumentVerificationVerifying = createSelector(
  selectDocumentVerificationState,
  (state) => state.verifying,
);
export const selectDocumentVerificationFileResult = createSelector(
  selectDocumentVerificationState,
  (state) => state.fileResult,
);
export const selectDocumentVerificationFileName = createSelector(
  selectDocumentVerificationState,
  (state) => state.fileName,
);
export const selectDocumentVerificationLookupResult = createSelector(
  selectDocumentVerificationState,
  (state) => state.lookupResult,
);
export const selectDocumentVerificationError = createSelector(selectDocumentVerificationState, (state) => state.error);
