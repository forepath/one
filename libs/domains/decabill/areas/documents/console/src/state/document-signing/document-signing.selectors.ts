import type { DocumentSigningField } from '@decabill/documents-api';
import { createFeatureSelector, createSelector } from '@ngrx/store';

import { DOCUMENT_SIGNING_STATE, type DocumentSigningState } from './document-signing.reducer';

export const selectDocumentSigningState = createFeatureSelector<DocumentSigningState>(DOCUMENT_SIGNING_STATE);

export const selectDocumentSigningTarget = createSelector(selectDocumentSigningState, (state) => state.target);
export const selectDocumentSigningSession = createSelector(selectDocumentSigningState, (state) => state.session);
export const selectDocumentSigningLoading = createSelector(selectDocumentSigningState, (state) => state.loading);
export const selectDocumentSigningLoadError = createSelector(selectDocumentSigningState, (state) => state.loadError);
export const selectDocumentSigningLoadErrorStatus = createSelector(
  selectDocumentSigningState,
  (state) => state.loadErrorStatus,
);
export const selectDocumentSigningRequestingCode = createSelector(
  selectDocumentSigningState,
  (state) => state.requestingCode,
);
export const selectDocumentSigningCodeSent = createSelector(selectDocumentSigningState, (state) => state.codeSent);
export const selectDocumentSigningConfirming = createSelector(selectDocumentSigningState, (state) => state.confirming);
export const selectDocumentSigningConfirmation = createSelector(
  selectDocumentSigningState,
  (state) => state.confirmation,
);
export const selectDocumentSigningSecondFactorChallenge = createSelector(
  selectDocumentSigningState,
  (state) => state.secondFactorChallenge,
);
export const selectDocumentSigningSubmitting = createSelector(selectDocumentSigningState, (state) => state.submitting);
export const selectDocumentSigningOutcome = createSelector(selectDocumentSigningState, (state) => state.outcome);
export const selectDocumentSigningResult = createSelector(selectDocumentSigningState, (state) => state.result);
export const selectDocumentSigningError = createSelector(selectDocumentSigningState, (state) => state.error);
export const selectDocumentSigningMessage = createSelector(selectDocumentSigningState, (state) => state.message);

/** The party's own fields (filled by the signer). */
export const selectDocumentSigningOwnFields = createSelector(
  selectDocumentSigningSession,
  (session): DocumentSigningField[] => session?.fields.filter((field) => field.own) ?? [],
);
