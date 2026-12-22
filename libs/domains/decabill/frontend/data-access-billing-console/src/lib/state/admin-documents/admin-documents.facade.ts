import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';

import type {
  AdminDocumentDeliveryChannel,
  AdminDocumentLinkInput,
  AdminDocumentStatus,
  CreateAdminDocumentDto,
  ReplaceAdminDocumentPartyDto,
  UpdateAdminDocumentDto,
} from '../../types/documents.types';

import {
  addAdminDocumentLink,
  clearAdminDocumentFeedback,
  createAdminDocument,
  deleteAdminDocument,
  deliverAdminDocument,
  loadAdminDocument,
  loadAdminDocuments,
  removeAdminDocumentLink,
  replaceAdminDocumentParty,
  resendAdminDocumentInvitation,
  sendAdminDocument,
  updateAdminDocument,
  voidAdminDocument,
} from './admin-documents.actions';
import {
  selectAdminDocumentDeletedId,
  selectAdminDocumentLastAction,
  selectAdminDocumentLastCreatedId,
  selectAdminDocumentLastDelivery,
  selectAdminDocumentLoadingDetail,
  selectAdminDocuments,
  selectAdminDocumentsActing,
  selectAdminDocumentsCreating,
  selectAdminDocumentsError,
  selectAdminDocumentsMutationError,
  selectAdminDocumentsLoading,
  selectAdminDocumentsSaving,
  selectAdminDocumentsState,
  selectAdminDocumentsStatusFilter,
  selectAdminDocumentsTotal,
  selectSelectedAdminDocument,
} from './admin-documents.selectors';

@Injectable()
export class AdminDocumentsFacade {
  private readonly store = inject(Store);

  getItems$() {
    return this.store.select(selectAdminDocuments);
  }

  getTotal$() {
    return this.store.select(selectAdminDocumentsTotal);
  }

  getStatusFilter$() {
    return this.store.select(selectAdminDocumentsStatusFilter);
  }

  getLoading$() {
    return this.store.select(selectAdminDocumentsLoading);
  }

  getError$() {
    return this.store.select(selectAdminDocumentsError);
  }

  /** Failure of the last create / save / publish / action (`getError$` covers loads only). */
  getMutationError$() {
    return this.store.select(selectAdminDocumentsMutationError);
  }

  getSelected$() {
    return this.store.select(selectSelectedAdminDocument);
  }

  getLoadingDetail$() {
    return this.store.select(selectAdminDocumentLoadingDetail);
  }

  getCreating$() {
    return this.store.select(selectAdminDocumentsCreating);
  }

  getSaving$() {
    return this.store.select(selectAdminDocumentsSaving);
  }

  getActing$() {
    return this.store.select(selectAdminDocumentsActing);
  }

  getLastCreatedId$() {
    return this.store.select(selectAdminDocumentLastCreatedId);
  }

  getDeletedId$() {
    return this.store.select(selectAdminDocumentDeletedId);
  }

  getLastAction$() {
    return this.store.select(selectAdminDocumentLastAction);
  }

  getLastDelivery$() {
    return this.store.select(selectAdminDocumentLastDelivery);
  }

  /** Loads one page (replace-page); `status: null` clears the status filter, omitted keeps it. */
  loadList(params?: { search?: string; page?: number; pageSize?: number; status?: AdminDocumentStatus | null }): void {
    this.store.dispatch(
      loadAdminDocuments({
        search: params?.search,
        page: params?.page,
        pageSize: params?.pageSize,
        status: params?.status,
      }),
    );
  }

  reload(): void {
    this.store
      .select(selectAdminDocumentsState)
      .pipe(take(1))
      .subscribe((state) =>
        this.store.dispatch(
          loadAdminDocuments({
            search: state.search ?? undefined,
            page: state.page,
            pageSize: state.pageSize,
            status: state.status,
          }),
        ),
      );
  }

  load(id: string): void {
    this.store.dispatch(loadAdminDocument({ id }));
  }

  create(dto: CreateAdminDocumentDto): void {
    this.store.dispatch(createAdminDocument({ dto }));
  }

  update(id: string, dto: UpdateAdminDocumentDto): void {
    this.store.dispatch(updateAdminDocument({ id, dto }));
  }

  delete(id: string): void {
    this.store.dispatch(deleteAdminDocument({ id }));
  }

  send(id: string): void {
    this.store.dispatch(sendAdminDocument({ id }));
  }

  void(id: string, reason: string): void {
    this.store.dispatch(voidAdminDocument({ id, reason }));
  }

  replaceParty(id: string, partyId: string, dto: ReplaceAdminDocumentPartyDto): void {
    this.store.dispatch(replaceAdminDocumentParty({ id, partyId, dto }));
  }

  resend(id: string, partyId: string): void {
    this.store.dispatch(resendAdminDocumentInvitation({ id, partyId }));
  }

  addLink(id: string, link: AdminDocumentLinkInput): void {
    this.store.dispatch(addAdminDocumentLink({ id, link }));
  }

  removeLink(id: string, linkId: string): void {
    this.store.dispatch(removeAdminDocumentLink({ id, linkId }));
  }

  deliver(id: string, channel: AdminDocumentDeliveryChannel): void {
    this.store.dispatch(deliverAdminDocument({ id, channel }));
  }

  clearFeedback(): void {
    this.store.dispatch(clearAdminDocumentFeedback());
  }
}
