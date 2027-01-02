import type {
  ConfirmDocumentSigningDto,
  DeclineDocumentDto,
  DocumentSigningCodeResponse,
  DocumentSigningConfirmation,
  DocumentSigningResult,
  DocumentSigningSession,
  DocumentSigningTarget,
  SignDocumentDto,
} from '@decabill/documents-api';
import type { SecondFactorChallenge } from '@forepath/identity/frontend';
import { createAction, props } from '@ngrx/store';

import type { PaperSignaturePayload } from '../../types/paper-signature.types';

/** What finished the signing step of the party. */
export type DocumentSigningOutcome = 'signed' | 'declined' | 'paper';

/** Opens the signing session of a target (resets the state of an earlier one). */
export const openDocumentSigning = createAction('[DocumentSigning] Open', props<{ target: DocumentSigningTarget }>());

export const loadDocumentSigningSession = createAction(
  '[DocumentSigning] Load Session',
  props<{ target: DocumentSigningTarget; quiet?: boolean }>(),
);

export const loadDocumentSigningSessionSuccess = createAction(
  '[DocumentSigning] Load Session Success',
  props<{ session: DocumentSigningSession }>(),
);

export const loadDocumentSigningSessionFailure = createAction(
  '[DocumentSigning] Load Session Failure',
  props<{ error: string; status: number | null }>(),
);

export const requestDocumentSigningCode = createAction(
  '[DocumentSigning] Request Code',
  props<{ target: DocumentSigningTarget }>(),
);

export const requestDocumentSigningCodeSuccess = createAction(
  '[DocumentSigning] Request Code Success',
  props<{ response: DocumentSigningCodeResponse }>(),
);

export const requestDocumentSigningCodeFailure = createAction(
  '[DocumentSigning] Request Code Failure',
  props<{ error: string }>(),
);

export const confirmDocumentSigning = createAction(
  '[DocumentSigning] Confirm',
  props<{ target: DocumentSigningTarget; dto: ConfirmDocumentSigningDto }>(),
);

export const confirmDocumentSigningSuccess = createAction(
  '[DocumentSigning] Confirm Success',
  props<{ confirmation: DocumentSigningConfirmation }>(),
);

/** `secondFactorChallenge`: the account step-up asks for (or rejected) the second factor. */
export const confirmDocumentSigningFailure = createAction(
  '[DocumentSigning] Confirm Failure',
  props<{ error: string; secondFactorChallenge: SecondFactorChallenge | null }>(),
);

export const signDocument = createAction(
  '[DocumentSigning] Sign',
  props<{ target: DocumentSigningTarget; dto: SignDocumentDto }>(),
);

export const declineDocument = createAction(
  '[DocumentSigning] Decline',
  props<{ target: DocumentSigningTarget; dto: DeclineDocumentDto }>(),
);

/** Paper signature by the signer, or (`partyId` set, employees only) on behalf of that party. */
export const uploadPaperSignature = createAction(
  '[DocumentSigning] Upload Paper',
  props<{ target: DocumentSigningTarget; payload: PaperSignaturePayload; partyId?: string }>(),
);

export const documentSigningActionSuccess = createAction(
  '[DocumentSigning] Action Success',
  props<{ target: DocumentSigningTarget; outcome: DocumentSigningOutcome; result: DocumentSigningResult }>(),
);

export const documentSigningActionFailure = createAction(
  '[DocumentSigning] Action Failure',
  props<{ error: string }>(),
);

/** Drops the confirmation (consumed by sign / decline / paper, or expired). */
export const clearDocumentSigningConfirmation = createAction('[DocumentSigning] Clear Confirmation');

export const clearDocumentSigningError = createAction('[DocumentSigning] Clear Error');

export const resetDocumentSigning = createAction('[DocumentSigning] Reset');
