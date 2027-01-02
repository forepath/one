import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import { lookupDocumentId, resetDocumentVerification, verifyDocumentFile } from './document-verification.actions';
import {
  selectDocumentVerificationError,
  selectDocumentVerificationFileName,
  selectDocumentVerificationFileResult,
  selectDocumentVerificationLookupResult,
  selectDocumentVerificationVerifying,
} from './document-verification.selectors';

/** Public verification page: verify an uploaded file or look up a printed Document ID. */
@Injectable()
export class DocumentVerificationFacade {
  private readonly store = inject(Store);

  readonly isVerifying = this.store.selectSignal(selectDocumentVerificationVerifying);
  readonly fileResult = this.store.selectSignal(selectDocumentVerificationFileResult);
  readonly fileName = this.store.selectSignal(selectDocumentVerificationFileName);
  readonly lookupResult = this.store.selectSignal(selectDocumentVerificationLookupResult);
  readonly error = this.store.selectSignal(selectDocumentVerificationError);

  verifyFile(file: File): void {
    this.store.dispatch(verifyDocumentFile({ file }));
  }

  lookup(documentId: string): void {
    this.store.dispatch(lookupDocumentId({ documentId }));
  }

  reset(): void {
    this.store.dispatch(resetDocumentVerification());
  }
}
