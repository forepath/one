import { Injectable, inject } from '@angular/core';
import type {
  AdminDocumentDeliveryChannel,
  AdminDocumentDetail,
  AdminDocumentLinkInput,
  AdminDocumentListItem,
  CreateAdminDocumentDto,
  DocumentStatus,
  ReplaceAdminDocumentPartyDto,
  UpdateAdminDocumentDto,
} from '@decabill/documents-api';
import { Store } from '@ngrx/store';
import { type Observable, take } from 'rxjs';

import type { DocumentSpoolJob } from '../../types/document-spool-jobs.types';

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
  type AdminDocumentAction,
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
  selectAdminDocumentsIsConflict,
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

  getItems$(): Observable<AdminDocumentListItem[]> {
    return this.store.select(selectAdminDocuments);
  }

  getTotal$(): Observable<number> {
    return this.store.select(selectAdminDocumentsTotal);
  }

  getStatusFilter$(): Observable<DocumentStatus | null> {
    return this.store.select(selectAdminDocumentsStatusFilter);
  }

  getLoading$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentsLoading);
  }

  getError$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentsError);
  }

  /** Failure of the last create / save / publish / action (`getError$` covers loads only). */
  getMutationError$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentsMutationError);
  }

  /** Whether somebody else was faster than the last save. */
  getIsConflict$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentsIsConflict);
  }

  getSelected$(): Observable<AdminDocumentDetail | null> {
    return this.store.select(selectSelectedAdminDocument);
  }

  getLoadingDetail$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentLoadingDetail);
  }

  getCreating$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentsCreating);
  }

  getSaving$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentsSaving);
  }

  getActing$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentsActing);
  }

  getLastCreatedId$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentLastCreatedId);
  }

  getDeletedId$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentDeletedId);
  }

  getLastAction$(): Observable<AdminDocumentAction | null> {
    return this.store.select(selectAdminDocumentLastAction);
  }

  getLastDelivery$(): Observable<DocumentSpoolJob | null> {
    return this.store.select(selectAdminDocumentLastDelivery);
  }

  /** Loads one page (replace-page); `status: null` clears the status filter, omitted keeps it. */
  loadList(params?: { search?: string; page?: number; pageSize?: number; status?: DocumentStatus | null }): void {
    this.store.dispatch(
      loadAdminDocuments({
        search: params?.search,
        page: params?.page,
        pageSize: params?.pageSize,
        status: params?.status,
      }),
    );
  }

  /** Live updates reload without a loading indicator. */
  reload(quiet = false): void {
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
            ...(quiet ? { quiet } : {}),
          }),
        ),
      );
  }

  load(id: string, quiet = false): void {
    this.store.dispatch(loadAdminDocument({ id, ...(quiet ? { quiet } : {}) }));
  }

  create(dto: CreateAdminDocumentDto): void {
    this.store.dispatch(createAdminDocument({ dto }));
  }

  update(id: string, dto: UpdateAdminDocumentDto, version: string): void {
    this.store.dispatch(updateAdminDocument({ id, dto, version }));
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
