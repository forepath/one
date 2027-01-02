import { Injectable, inject } from '@angular/core';
import type {
  ConfirmDocumentSigningDto,
  DeclineDocumentDto,
  DocumentSigningTarget,
  SignDocumentDto,
} from '@decabill/documents-api';
import { Store } from '@ngrx/store';

import type { PaperSignaturePayload } from '../../types/paper-signature.types';

import {
  clearDocumentSigningConfirmation,
  clearDocumentSigningError,
  confirmDocumentSigning,
  declineDocument,
  loadDocumentSigningSession,
  openDocumentSigning,
  requestDocumentSigningCode,
  resetDocumentSigning,
  signDocument,
  uploadPaperSignature,
} from './document-signing.actions';
import {
  selectDocumentSigningCodeSent,
  selectDocumentSigningConfirmation,
  selectDocumentSigningConfirming,
  selectDocumentSigningError,
  selectDocumentSigningLoadError,
  selectDocumentSigningLoadErrorStatus,
  selectDocumentSigningLoading,
  selectDocumentSigningMessage,
  selectDocumentSigningOutcome,
  selectDocumentSigningOwnFields,
  selectDocumentSigningRequestingCode,
  selectDocumentSigningResult,
  selectDocumentSigningSecondFactorChallenge,
  selectDocumentSigningSession,
  selectDocumentSigningSubmitting,
  selectDocumentSigningTarget,
} from './document-signing.selectors';

/** Signing of one document by one party (customer, employee or external signer). */
@Injectable()
export class DocumentSigningFacade {
  private readonly store = inject(Store);

  readonly target$ = this.store.select(selectDocumentSigningTarget);
  readonly session$ = this.store.select(selectDocumentSigningSession);
  readonly ownFields$ = this.store.select(selectDocumentSigningOwnFields);
  readonly loading$ = this.store.select(selectDocumentSigningLoading);
  readonly loadError$ = this.store.select(selectDocumentSigningLoadError);
  readonly loadErrorStatus$ = this.store.select(selectDocumentSigningLoadErrorStatus);
  readonly requestingCode$ = this.store.select(selectDocumentSigningRequestingCode);
  readonly codeSent$ = this.store.select(selectDocumentSigningCodeSent);
  readonly confirming$ = this.store.select(selectDocumentSigningConfirming);
  readonly confirmation$ = this.store.select(selectDocumentSigningConfirmation);
  readonly secondFactorChallenge$ = this.store.select(selectDocumentSigningSecondFactorChallenge);
  readonly submitting$ = this.store.select(selectDocumentSigningSubmitting);
  readonly outcome$ = this.store.select(selectDocumentSigningOutcome);
  readonly result$ = this.store.select(selectDocumentSigningResult);
  readonly error$ = this.store.select(selectDocumentSigningError);
  readonly message$ = this.store.select(selectDocumentSigningMessage);

  open(target: DocumentSigningTarget): void {
    this.store.dispatch(openDocumentSigning({ target }));
  }

  /** Live updates keep the form if the server does not answer. */
  reload(target: DocumentSigningTarget, quiet = false): void {
    this.store.dispatch(loadDocumentSigningSession({ target, ...(quiet ? { quiet } : {}) }));
  }

  requestCode(target: DocumentSigningTarget): void {
    this.store.dispatch(requestDocumentSigningCode({ target }));
  }

  confirm(target: DocumentSigningTarget, dto: ConfirmDocumentSigningDto): void {
    this.store.dispatch(confirmDocumentSigning({ target, dto }));
  }

  sign(target: DocumentSigningTarget, dto: SignDocumentDto): void {
    this.store.dispatch(signDocument({ target, dto }));
  }

  decline(target: DocumentSigningTarget, dto: DeclineDocumentDto): void {
    this.store.dispatch(declineDocument({ target, dto }));
  }

  uploadPaper(target: DocumentSigningTarget, payload: PaperSignaturePayload, partyId?: string): void {
    this.store.dispatch(uploadPaperSignature({ target, payload, ...(partyId ? { partyId } : {}) }));
  }

  clearConfirmation(): void {
    this.store.dispatch(clearDocumentSigningConfirmation());
  }

  clearError(): void {
    this.store.dispatch(clearDocumentSigningError());
  }

  reset(): void {
    this.store.dispatch(resetDocumentSigning());
  }
}
