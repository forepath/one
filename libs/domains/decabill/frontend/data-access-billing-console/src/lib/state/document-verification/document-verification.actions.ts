import { createAction, props } from '@ngrx/store';

import type { DocumentIdLookupResult, DocumentVerificationResult } from '../../types/document-signing.types';

export const verifyDocumentFile = createAction('[DocumentVerification] Verify File', props<{ file: File }>());

export const verifyDocumentFileSuccess = createAction(
  '[DocumentVerification] Verify File Success',
  props<{ result: DocumentVerificationResult }>(),
);

export const lookupDocumentId = createAction(
  '[DocumentVerification] Lookup Document ID',
  props<{ documentId: string }>(),
);

export const lookupDocumentIdSuccess = createAction(
  '[DocumentVerification] Lookup Document ID Success',
  props<{ result: DocumentIdLookupResult }>(),
);

export const documentVerificationFailure = createAction('[DocumentVerification] Failure', props<{ error: string }>());

export const resetDocumentVerification = createAction('[DocumentVerification] Reset');
