import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import type { CustomerDocumentListParams } from '../../types/documents-customer.types';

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

  loadToSign(): void {
    this.store.dispatch(loadDocumentsToSign());
  }

  load(params: CustomerDocumentListParams): void {
    this.store.dispatch(loadDocuments({ params }));
  }

  loadDetail(id: string): void {
    this.store.dispatch(loadDocumentDetail({ id }));
  }

  clearDetail(): void {
    this.store.dispatch(clearDocumentDetail());
  }
}
