import { createReducer, on } from '@ngrx/store';

import type { DocumentIdLookupResult, DocumentVerificationResult } from '../../types/document-signing.types';

import {
  documentVerificationFailure,
  lookupDocumentId,
  lookupDocumentIdSuccess,
  resetDocumentVerification,
  verifyDocumentFile,
  verifyDocumentFileSuccess,
} from './document-verification.actions';

export interface DocumentVerificationState {
  verifying: boolean;
  /** Result of the last file upload (cleared by a Document ID lookup and vice versa). */
  fileResult: DocumentVerificationResult | null;
  /** Name of the verified file. */
  fileName: string | null;
  lookupResult: DocumentIdLookupResult | null;
  error: string | null;
}

export const initialDocumentVerificationState: DocumentVerificationState = {
  verifying: false,
  fileResult: null,
  fileName: null,
  lookupResult: null,
  error: null,
};

export const documentVerificationReducer = createReducer(
  initialDocumentVerificationState,
  on(verifyDocumentFile, (_state, { file }) => ({
    ...initialDocumentVerificationState,
    verifying: true,
    fileName: file.name,
  })),
  on(verifyDocumentFileSuccess, (state, { result }) => ({ ...state, verifying: false, fileResult: result })),
  on(lookupDocumentId, () => ({ ...initialDocumentVerificationState, verifying: true })),
  on(lookupDocumentIdSuccess, (state, { result }) => ({ ...state, verifying: false, lookupResult: result })),
  on(documentVerificationFailure, (state, { error }) => ({ ...state, verifying: false, error })),
  on(resetDocumentVerification, () => initialDocumentVerificationState),
);
