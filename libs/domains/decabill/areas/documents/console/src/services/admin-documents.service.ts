import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AdminDocumentDeliveryChannel,
  AdminDocumentDetail,
  AdminDocumentLinkInput,
  AdminDocumentListParams,
  CreateAdminDocumentDto,
  PaginatedAdminDocumentsResponse,
  PreviewAdminDocumentDto,
  ReplaceAdminDocumentPartyDto,
  UpdateAdminDocumentDto,
} from '@decabill/documents-api';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { withVersion } from '@forepath/shared/frontend/util-versions';
import { Observable } from 'rxjs';

import type { DocumentSpoolJob } from '../types/document-spool-jobs.types';

/** Signable documents of the administration (`/admin/billing/documents`). */
@Injectable({
  providedIn: 'root',
})
export class AdminDocumentsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/documents`;
  }

  list(params?: AdminDocumentListParams): Observable<PaginatedAdminDocumentsResponse> {
    let httpParams = new HttpParams();

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params?.status) httpParams = httpParams.set('status', params.status);

    if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

    if (params?.linkType) httpParams = httpParams.set('linkType', params.linkType);

    if (params?.targetId) httpParams = httpParams.set('targetId', params.targetId);

    return this.http.get<PaginatedAdminDocumentsResponse>(this.baseUrl, { params: httpParams });
  }

  get(id: string): Observable<AdminDocumentDetail> {
    return this.http.get<AdminDocumentDetail>(`${this.baseUrl}/${id}`);
  }

  create(dto: CreateAdminDocumentDto): Observable<AdminDocumentDetail> {
    return this.http.post<AdminDocumentDetail>(this.baseUrl, dto);
  }

  /** Saves the draft (omitted fields stay; `parties` replaces the list). */
  update(id: string, dto: UpdateAdminDocumentDto, version: string): Observable<AdminDocumentDetail> {
    return this.http.put<AdminDocumentDetail>(`${this.baseUrl}/${id}`, dto, withVersion(version));
  }

  /** Deletes a draft. */
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  /** PDF of the draft (optionally of unsaved editor state); sent documents return their content PDF. */
  preview(id: string, dto: PreviewAdminDocumentDto = {}): Observable<Blob> {
    return this.http.post(`${this.baseUrl}/${id}/preview`, dto, { responseType: 'blob' });
  }

  /** Freezes the draft, archives the content PDF and invites the first signers. */
  send(id: string): Observable<AdminDocumentDetail> {
    return this.http.post<AdminDocumentDetail>(`${this.baseUrl}/${id}/send`, {});
  }

  void(id: string, reason: string): Observable<AdminDocumentDetail> {
    return this.http.post<AdminDocumentDetail>(`${this.baseUrl}/${id}/void`, { reason });
  }

  /** Replaces an unsigned party (same role and signing order). */
  replaceParty(id: string, partyId: string, dto: ReplaceAdminDocumentPartyDto): Observable<AdminDocumentDetail> {
    return this.http.post<AdminDocumentDetail>(`${this.baseUrl}/${id}/parties/${partyId}/replace`, dto);
  }

  /** Sends the invitation of an invited party again. */
  resend(id: string, partyId: string): Observable<AdminDocumentDetail> {
    return this.http.post<AdminDocumentDetail>(`${this.baseUrl}/${id}/resend/${partyId}`, {});
  }

  /** The frozen content PDF every signer signs. */
  downloadContent(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/content`, { responseType: 'blob' });
  }

  /** The final signed PDF (completed documents). */
  downloadFinal(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/final`, { responseType: 'blob' });
  }

  addLink(id: string, dto: AdminDocumentLinkInput): Observable<AdminDocumentDetail> {
    return this.http.post<AdminDocumentDetail>(`${this.baseUrl}/${id}/links`, dto);
  }

  removeLink(id: string, linkId: string): Observable<AdminDocumentDetail> {
    return this.http.delete<AdminDocumentDetail>(`${this.baseUrl}/${id}/links/${linkId}`);
  }

  /** Sends the final PDF of a completed document to its customer (spooled email or letter). */
  deliver(id: string, channel: AdminDocumentDeliveryChannel): Observable<DocumentSpoolJob> {
    return this.http.post<DocumentSpoolJob>(`${this.baseUrl}/${id}/deliver`, { channel });
  }

  /** Queues a printout of the final (default) or content PDF in the spooler. */
  spoolPdf(id: string, document: 'final' | 'content' = 'final'): Observable<DocumentSpoolJob> {
    return this.http.post<DocumentSpoolJob>(`${this.baseUrl}/${id}/pdf/spool`, { document });
  }
}
