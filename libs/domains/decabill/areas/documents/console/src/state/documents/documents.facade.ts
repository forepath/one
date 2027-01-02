import { Injectable, inject } from '@angular/core';
import type { CustomerDocumentListParams } from '@decabill/documents-api';
import { Store } from '@ngrx/store';

import { clearDocumentDetail, loadDocumentDetail, loadDocuments, loadDocumentsToSign } from './documents.actions';
import {
  selectDocumentDetail,
  selectDocumentDetailError,
  selectDocumentDetailLoading,
  selectDocumentsError,
  selectDocumentsItems,
  selectDocumentsLoading,
  selectDocumentsToSign,
  selectDocumentsToSignError,
  selectDocumentsToSignLoading,
  selectDocumentsTotal,
} from './documents.selectors';

/** Documents of the signed-in customer: open signature requests, history and one document's detail. */
@Injectable()
export class DocumentsFacade {
  private readonly store = inject(Store);

  readonly toSign$ = this.store.select(selectDocumentsToSign);
  readonly toSignLoading$ = this.store.select(selectDocumentsToSignLoading);
  readonly toSignError$ = this.store.select(selectDocumentsToSignError);
  readonly items$ = this.store.select(selectDocumentsItems);
  readonly total$ = this.store.select(selectDocumentsTotal);
  readonly loading$ = this.store.select(selectDocumentsLoading);
  readonly error$ = this.store.select(selectDocumentsError);
  readonly detail$ = this.store.select(selectDocumentDetail);
  readonly detailLoading$ = this.store.select(selectDocumentDetailLoading);
  readonly detailError$ = this.store.select(selectDocumentDetailError);

  /** Live updates load without a loading indicator. */
  loadToSign(quiet = false): void {
    this.store.dispatch(loadDocumentsToSign(quiet ? { quiet } : {}));
  }

  load(params: CustomerDocumentListParams, quiet = false): void {
    this.store.dispatch(loadDocuments({ params, ...(quiet ? { quiet } : {}) }));
  }

  loadDetail(id: string): void {
    this.store.dispatch(loadDocumentDetail({ id }));
  }

  clearDetail(): void {
    this.store.dispatch(clearDocumentDetail());
  }
}
