import type { DocumentIdLookupResult, DocumentVerificationResult } from '@decabill/signing-api';
import { createReducer, on } from '@ngrx/store';

import {
  documentVerificationFailure,
  lookupDocumentId,
  lookupDocumentIdSuccess,
  resetDocumentVerification,
  verifyDocumentFile,
  verifyDocumentFileSuccess,
} from './document-verification.actions';

export const DOCUMENT_VERIFICATION_STATE = 'documentVerification';

export interface DocumentVerificationState {
  verifying: boolean;
  /** Result of the last file upload (cleared by a Document ID lookup and vice versa). */
  fileResult: DocumentVerificationResult | null;
  /** Name of the verified file. */
  fileName: string | null;
  lookupResult: DocumentIdLookupResult | null;
  error: string | null;
}

export const INITIAL_DOCUMENT_VERIFICATION_STATE: DocumentVerificationState = {
  verifying: false,
  fileResult: null,
  fileName: null,
  lookupResult: null,
  error: null,
};

export const documentVerificationReducer = createReducer(
  INITIAL_DOCUMENT_VERIFICATION_STATE,
  on(verifyDocumentFile, (_state, { file }) => ({
    ...INITIAL_DOCUMENT_VERIFICATION_STATE,
    verifying: true,
    fileName: file.name,
  })),
  on(verifyDocumentFileSuccess, (state, { result }) => ({ ...state, verifying: false, fileResult: result })),
  on(lookupDocumentId, () => ({ ...INITIAL_DOCUMENT_VERIFICATION_STATE, verifying: true })),
  on(lookupDocumentIdSuccess, (state, { result }) => ({ ...state, verifying: false, lookupResult: result })),
  on(documentVerificationFailure, (state, { error }) => ({ ...state, verifying: false, error })),
  on(resetDocumentVerification, () => INITIAL_DOCUMENT_VERIFICATION_STATE),
);
