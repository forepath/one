import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { SpoolJob } from '@decabill/output-api';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type { PaginatedBillingAuditLogsResponse } from '../types/billing.types';
import type {
  AdminOfferDetailResponse,
  AdminOfferStatisticsParams,
  ArchiveAdminOfferDto,
  CreateAdminOfferDto,
  OfferListParams,
  OfferStatisticsResponse,
  PaginatedOffersResponse,
  RevokeAdminOfferDto,
  AcceptAdminOfferDto,
  DeclineAdminOfferDto,
  IssueHeldOfferInvoiceDto,
  RescheduleHeldOfferInvoiceDto,
  UpdateAdminOfferDto,
} from '../types/offers.types';
import type { AdminOfferListItem } from '../types/offers.types';
import type { MarkDocumentSentDto } from '../types/spooler.types';

import { AdminSpoolerService } from './admin-spooler.service';

@Injectable({
  providedIn: 'root',
})
export class AdminOffersService {
  private readonly http = inject(HttpClient);
  private readonly spooler = inject(AdminSpoolerService);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  list(params?: OfferListParams): Observable<PaginatedOffersResponse<AdminOfferListItem>> {
    return this.http.get<PaginatedOffersResponse<AdminOfferListItem>>(`${this.apiUrl}/admin/billing/offers`, {
      params: this.buildListParams(params),
    });
  }

  get(id: string): Observable<AdminOfferDetailResponse> {
    return this.http.get<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}`);
  }

  create(dto: CreateAdminOfferDto): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers`, dto);
  }

  update(id: string, dto: UpdateAdminOfferDto): Observable<AdminOfferDetailResponse> {
    return this.http.put<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}`, dto);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/admin/billing/offers/${id}`);
  }

  archive(id: string, dto?: ArchiveAdminOfferDto): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}/archive`, dto ?? {});
  }

  /** Emails an offer that was archived without notification (spooled; counts as sent right away). */
  send(id: string): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}/send`, {});
  }

  /** Posts an offer archived without notification as a physical letter (spooled, postal provider). */
  sendLetter(id: string): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}/send-letter`, {});
  }

  /** Records that an offer was sent outside Decabill (nothing is sent). */
  markSent(id: string, dto: MarkDocumentSentDto = {}): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}/mark-sent`, dto);
  }

  revoke(id: string, dto?: RevokeAdminOfferDto): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}/revoke`, dto ?? {});
  }

  /** Records the customer's acceptance given outside the system. */
  accept(id: string, dto?: AcceptAdminOfferDto): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}/accept`, dto ?? {});
  }

  /** Records the customer's decline given outside the system. */
  decline(id: string, dto?: DeclineAdminOfferDto): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}/decline`, dto ?? {});
  }

  /** Stored PDF of a sent offer (`404` while the offer is a draft). */
  /** Offer PDF, rendered by the spooler (the job and its file stay on the Spooler page). */
  downloadPdf(id: string): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.apiUrl}/admin/billing/offers/${id}/pdf/spool`, {}),
    );
  }

  /** Order confirmation PDF of an accepted offer, rendered by the spooler. */
  downloadConfirmationPdf(id: string): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.apiUrl}/admin/billing/offers/${id}/confirmation/pdf/spool`, {}),
    );
  }

  /** Emails an order confirmation that was not sent yet (spooled). */
  sendConfirmation(id: string): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(`${this.apiUrl}/admin/billing/offers/${id}/confirmation/send`, {});
  }

  /** Posts an order confirmation that was not sent yet as a letter (spooled). */
  sendConfirmationLetter(id: string): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(
      `${this.apiUrl}/admin/billing/offers/${id}/confirmation/send-letter`,
      {},
    );
  }

  /** Issues an invoice held for the accepted offer now. */
  issueHeldInvoice(
    id: string,
    invoiceId: string,
    dto?: IssueHeldOfferInvoiceDto,
  ): Observable<AdminOfferDetailResponse> {
    return this.http.post<AdminOfferDetailResponse>(
      `${this.apiUrl}/admin/billing/offers/${id}/invoices/${invoiceId}/issue`,
      dto ?? {},
    );
  }

  /** Moves the release date of a held invoice (null: hold until issued by an admin). */
  rescheduleHeldInvoice(
    id: string,
    invoiceId: string,
    dto: RescheduleHeldOfferInvoiceDto,
  ): Observable<AdminOfferDetailResponse> {
    return this.http.patch<AdminOfferDetailResponse>(
      `${this.apiUrl}/admin/billing/offers/${id}/invoices/${invoiceId}`,
      dto,
    );
  }

  getStatistics(params?: AdminOfferStatisticsParams): Observable<OfferStatisticsResponse> {
    return this.http.get<OfferStatisticsResponse>(`${this.apiUrl}/admin/billing/offers/statistics`, {
      params: this.buildStatisticsParams(params),
    });
  }

  listAuditLogs(
    offerId: string,
    params?: { limit?: number; offset?: number },
  ): Observable<PaginatedBillingAuditLogsResponse> {
    let httpParams = new HttpParams();

    if (params?.limit != null) {
      httpParams = httpParams.set('limit', String(params.limit));
    }

    if (params?.offset != null) {
      httpParams = httpParams.set('offset', String(params.offset));
    }

    return this.http.get<PaginatedBillingAuditLogsResponse>(
      `${this.apiUrl}/admin/billing/offers/${offerId}/audit-logs`,
      { params: httpParams },
    );
  }

  private buildListParams(params?: OfferListParams): HttpParams {
    let httpParams = new HttpParams();

    if (params?.limit != null) {
      httpParams = httpParams.set('limit', String(params.limit));
    }

    if (params?.offset != null) {
      httpParams = httpParams.set('offset', String(params.offset));
    }

    if (params?.search?.trim()) {
      httpParams = httpParams.set('search', params.search.trim());
    }

    if (params?.userId) {
      httpParams = httpParams.set('userId', params.userId);
    }

    return httpParams;
  }

  private buildStatisticsParams(params?: AdminOfferStatisticsParams): HttpParams {
    let httpParams = new HttpParams();

    if (params?.from) {
      httpParams = httpParams.set('from', params.from);
    }

    if (params?.to) {
      httpParams = httpParams.set('to', params.to);
    }

    if (params?.groupBy) {
      httpParams = httpParams.set('groupBy', params.groupBy);
    }

    if (params?.userId) {
      httpParams = httpParams.set('userId', params.userId);
    }

    return httpParams;
  }
}
