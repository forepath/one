import type {
  DocumentSigningConfirmation,
  DocumentSigningResult,
  DocumentSigningSession,
  DocumentSigningTarget,
} from '@decabill/documents-api';
import type { SecondFactorChallenge } from '@forepath/identity/frontend';
import { createReducer, on } from '@ngrx/store';

import {
  clearDocumentSigningConfirmation,
  clearDocumentSigningError,
  confirmDocumentSigning,
  confirmDocumentSigningFailure,
  confirmDocumentSigningSuccess,
  declineDocument,
  documentSigningActionFailure,
  documentSigningActionSuccess,
  type DocumentSigningOutcome,
  loadDocumentSigningSession,
  loadDocumentSigningSessionFailure,
  loadDocumentSigningSessionSuccess,
  openDocumentSigning,
  requestDocumentSigningCode,
  requestDocumentSigningCodeFailure,
  requestDocumentSigningCodeSuccess,
  resetDocumentSigning,
  signDocument,
  uploadPaperSignature,
} from './document-signing.actions';

export const DOCUMENT_SIGNING_STATE = 'documentSigning';

/** Answer of the signing API when the confirmation token is no longer valid (`… Please confirm again.`). */
export const DOCUMENT_SIGNING_CONFIRMATION_REJECTED_PATTERN = /confirmation is invalid or has expired/i;

function isConfirmationRejected(error: string): boolean {
  return DOCUMENT_SIGNING_CONFIRMATION_REJECTED_PATTERN.test(error);
}

export interface DocumentSigningState {
  target: DocumentSigningTarget | null;
  session: DocumentSigningSession | null;
  loading: boolean;
  /** The session could not be loaded (link invalid / expired, no access). */
  loadError: string | null;
  loadErrorStatus: number | null;
  requestingCode: boolean;
  /** A code was emailed (email code confirmation). */
  codeSent: boolean;
  codeExpiresAt: string | null;
  confirming: boolean;
  confirmation: DocumentSigningConfirmation | null;
  secondFactorChallenge: SecondFactorChallenge | null;
  /** Sign, decline or paper upload in flight. */
  submitting: boolean;
  outcome: DocumentSigningOutcome | null;
  result: DocumentSigningResult | null;
  error: string | null;
  message: string | null;
}

export const initialDocumentSigningState: DocumentSigningState = {
  target: null,
  session: null,
  loading: false,
  loadError: null,
  loadErrorStatus: null,
  requestingCode: false,
  codeSent: false,
  codeExpiresAt: null,
  confirming: false,
  confirmation: null,
  secondFactorChallenge: null,
  submitting: false,
  outcome: null,
  result: null,
  error: null,
  message: null,
};

export const documentSigningReducer = createReducer(
  initialDocumentSigningState,
  on(openDocumentSigning, (_state, { target }) => ({ ...initialDocumentSigningState, target, loading: true })),
  on(loadDocumentSigningSession, (state, { target }) => ({
    ...state,
    target,
    loading: true,
    loadError: null,
    loadErrorStatus: null,
  })),
  on(loadDocumentSigningSessionSuccess, (state, { session }) => ({ ...state, session, loading: false })),
  on(loadDocumentSigningSessionFailure, (state, { error, status }) => ({
    ...state,
    loading: false,
    loadError: error,
    loadErrorStatus: status,
  })),
  on(requestDocumentSigningCode, (state) => ({ ...state, requestingCode: true, error: null, message: null })),
  on(requestDocumentSigningCodeSuccess, (state, { response }) => ({
    ...state,
    requestingCode: false,
    codeSent: true,
    codeExpiresAt: response.expiresAt ?? null,
    message: response.message,
  })),
  on(requestDocumentSigningCodeFailure, (state, { error }) => ({ ...state, requestingCode: false, error })),
  on(confirmDocumentSigning, (state) => ({ ...state, confirming: true, error: null, message: null })),
  on(confirmDocumentSigningSuccess, (state, { confirmation }) => ({
    ...state,
    confirming: false,
    confirmation,
    secondFactorChallenge: null,
  })),
  on(confirmDocumentSigningFailure, (state, { error, secondFactorChallenge }) => ({
    ...state,
    confirming: false,
    // A second-factor request is a prompt, not an error (a rejected factor keeps its message).
    error: secondFactorChallenge && secondFactorChallenge.code.endsWith('_REQUIRED') ? null : error,
    secondFactorChallenge: secondFactorChallenge ?? state.secondFactorChallenge,
  })),
  on(signDocument, declineDocument, uploadPaperSignature, (state) => ({
    ...state,
    submitting: true,
    error: null,
    message: null,
  })),
  on(documentSigningActionSuccess, (state, { outcome, result }) => ({
    ...state,
    submitting: false,
    outcome,
    result,
    // The confirmation token is single use.
    confirmation: null,
  })),
  on(documentSigningActionFailure, (state, { error }) => ({
    ...state,
    submitting: false,
    error,
    // The server rejected the confirmation (expired / used): the signer confirms again.
    confirmation: isConfirmationRejected(error) ? null : state.confirmation,
  })),
  on(clearDocumentSigningConfirmation, (state) => ({ ...state, confirmation: null, secondFactorChallenge: null })),
  on(clearDocumentSigningError, (state) => ({ ...state, error: null })),
  on(resetDocumentSigning, () => initialDocumentSigningState),
);
