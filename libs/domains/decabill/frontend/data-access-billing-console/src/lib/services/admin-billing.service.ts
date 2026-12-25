import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { map, Observable } from 'rxjs';

import type { AdminOverviewParams, AdminOverviewResponse } from '../types/admin-overview.types';
import type {
  AdminBillNowDto,
  AdminBillNowResponse,
  AdminBillingStatisticsParams,
  AdminBillingSummaryResponse,
  AdminOpenOverdueListParams,
  AdminSubscriptionsListParams,
  BillingDunningStatistics,
  BillingStatisticsByCountry,
  BillingStatisticsByProduct,
  BillingStatisticsSummary,
  CreateManualInvoiceDto,
  IssueManualInvoiceDto,
  ManualInvoiceDetailResponse,
  InvoiceSettlementResponse,
  MarkInvoicePaymentStatusDto,
  PaginatedAdminInvoicesResponse,
  RecordInvoiceSettlementDto,
  PaginatedAdminSubscriptionsResponse,
  PaginatedBillingAuditLogsResponse,
  PaginatedUsageMeterEntriesResponse,
  AdminInvoiceListItem,
  AdminSubscriptionListItem,
  ServerInfoResponse,
  ServiceSuspensionResponse,
  SubscriptionItemDetailResponse,
  SubscriptionItemResponse,
  SubscriptionResponse,
  SubscriptionSshAccessKeyResponse,
  SuspendServiceDto,
  UpdateManualInvoiceDto,
  VoidInvoiceDto,
  CreateUsageMeterEntryDto,
  MeterHistoryFilters,
  SubscriptionMeterHistory,
  UpdateUsageMeterEntryDto,
  UsageMeterEntryResponse,
} from '../types/billing.types';
import type {
  AdminDatevExportListParams,
  AdminFileManagerListParams,
  AdminFileManagerListResponse,
  AdminFileVerifyResponse,
  BillingCapabilitiesResponse,
  PaginatedAdminDatevExportsResponse,
  TriggerDatevExportDto,
  TriggerDatevExportResponse,
} from '../types/billing.types';
import type { TaxPreviewRequestDto, TaxPreviewResponse } from '../types/billing.types';
import type { EffectiveDocumentTerms } from '../types/document-terms.types';
import type { MarkDocumentSentDto, SpoolJob } from '../types/spooler.types';

import { AdminSpoolerService } from './admin-spooler.service';

/** Document variants the console spools for an invoice (`POST …/documents/spool`). */
type InvoiceSpoolDocumentVariant = 'invoice' | 'void' | 'effort_report' | 'einvoice';

@Injectable({
  providedIn: 'root',
})
export class AdminBillingService {
  private readonly http = inject(HttpClient);
  private readonly spooler = inject(AdminSpoolerService);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  getSummary(): Observable<AdminBillingSummaryResponse> {
    return this.http.get<AdminBillingSummaryResponse>(`${this.apiUrl}/admin/billing/summary`);
  }

  /** Admin overview of the request tenant, another tenant or `all` (cross-tenant access only). */
  getOverview(params: AdminOverviewParams): Observable<AdminOverviewResponse> {
    let httpParams = new HttpParams();

    if (params.viewTenantId) httpParams = httpParams.set('viewTenantId', params.viewTenantId);

    if (params.from) httpParams = httpParams.set('from', params.from);

    if (params.to) httpParams = httpParams.set('to', params.to);

    if (params.groupBy) httpParams = httpParams.set('groupBy', params.groupBy);

    return this.http.get<AdminOverviewResponse>(`${this.apiUrl}/admin/billing/overview`, { params: httpParams });
  }

  billNow(dto: AdminBillNowDto): Observable<AdminBillNowResponse> {
    return this.http.post<AdminBillNowResponse>(`${this.apiUrl}/admin/billing/bill-now`, dto);
  }

  listOpenOverdue(params: AdminOpenOverdueListParams): Observable<PaginatedAdminInvoicesResponse> {
    let httpParams = new HttpParams();

    if (params.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params.search) httpParams = httpParams.set('search', params.search);

    if (params.userId) httpParams = httpParams.set('userId', params.userId);

    return this.http.get<PaginatedAdminInvoicesResponse>(`${this.apiUrl}/admin/billing/invoices`, {
      params: httpParams,
    });
  }

  voidInvoice(invoiceRefId: string, dto?: VoidInvoiceDto): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/void`,
      dto ?? {},
    );
  }

  /** Emails an invoice that was issued without notification (spooled; the invoice counts as sent right away). */
  sendInvoice(invoiceRefId: string): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(`${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/send`, {});
  }

  /** Emails the credit note of an invoice that was voided without notification (spooled). */
  sendCreditNote(invoiceRefId: string): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/send-credit-note`,
      {},
    );
  }

  /** Posts an invoice issued without notification as a physical letter (spooled, postal provider). */
  sendInvoiceLetter(invoiceRefId: string): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/send-letter`,
      {},
    );
  }

  /** Posts the credit note of an invoice voided without notification as a physical letter (spooled). */
  sendCreditNoteLetter(invoiceRefId: string): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/send-credit-note-letter`,
      {},
    );
  }

  /** Records that an invoice was sent outside Decabill (nothing is sent). */
  markInvoiceSent(invoiceRefId: string, dto: MarkDocumentSentDto = {}): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(`${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/mark-sent`, dto);
  }

  /** Records that the credit note of a voided invoice was sent outside Decabill. */
  markCreditNoteSent(invoiceRefId: string, dto: MarkDocumentSentDto = {}): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/mark-credit-note-sent`,
      dto,
    );
  }

  markPaid(invoiceRefId: string, dto?: MarkInvoicePaymentStatusDto): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/mark-paid`,
      dto ?? {},
    );
  }

  markUnpaid(invoiceRefId: string, dto?: MarkInvoicePaymentStatusDto): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/mark-unpaid`,
      dto ?? {},
    );
  }

  /** Writes off the (remaining) balance as uncollectible. */
  writeOffInvoice(invoiceRefId: string, dto?: RecordInvoiceSettlementDto): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/write-off`,
      dto ?? {},
    );
  }

  /** Records a manual refund of a customer credit (negative balance due). */
  refundInvoice(invoiceRefId: string, dto?: RecordInvoiceSettlementDto): Observable<AdminInvoiceListItem> {
    return this.http.post<AdminInvoiceListItem>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/refund`,
      dto ?? {},
    );
  }

  listInvoiceSettlements(invoiceRefId: string): Observable<InvoiceSettlementResponse[]> {
    return this.http.get<InvoiceSettlementResponse[]>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/settlements`,
    );
  }

  /** Structured e-invoice XML (format of the invoice snapshot). */
  /** E-invoice XML, rendered by the spooler (the job and its file stay on the Spooler page). */
  downloadInvoiceEinvoice(invoiceRefId: string): Observable<Blob> {
    return this.spoolInvoiceDocument(invoiceRefId, 'einvoice');
  }

  listAuditLogs(invoiceRefId: string, limit = 20, offset = 0): Observable<PaginatedBillingAuditLogsResponse> {
    const params = new HttpParams().set('limit', String(limit)).set('offset', String(offset));

    return this.http.get<PaginatedBillingAuditLogsResponse>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/audit-logs`,
      { params },
    );
  }

  getStatisticsSummary(params: AdminBillingStatisticsParams): Observable<BillingStatisticsSummary> {
    let httpParams = new HttpParams();

    if (params.from) httpParams = httpParams.set('from', params.from);

    if (params.to) httpParams = httpParams.set('to', params.to);

    if (params.groupBy) httpParams = httpParams.set('groupBy', params.groupBy);

    if (params.userId) httpParams = httpParams.set('userId', params.userId);

    return this.http.get<BillingStatisticsSummary>(`${this.apiUrl}/admin/billing/statistics/summary`, {
      params: httpParams,
    });
  }

  getStatisticsByProduct(params: AdminBillingStatisticsParams): Observable<BillingStatisticsByProduct> {
    let httpParams = new HttpParams();

    if (params.from) httpParams = httpParams.set('from', params.from);

    if (params.to) httpParams = httpParams.set('to', params.to);

    if (params.userId) httpParams = httpParams.set('userId', params.userId);

    return this.http.get<BillingStatisticsByProduct>(`${this.apiUrl}/admin/billing/statistics/by-product`, {
      params: httpParams,
    });
  }

  getStatisticsByCountry(params: AdminBillingStatisticsParams): Observable<BillingStatisticsByCountry> {
    let httpParams = new HttpParams();

    if (params.from) httpParams = httpParams.set('from', params.from);

    if (params.to) httpParams = httpParams.set('to', params.to);

    if (params.userId) httpParams = httpParams.set('userId', params.userId);

    return this.http.get<BillingStatisticsByCountry>(`${this.apiUrl}/admin/billing/statistics/by-country`, {
      params: httpParams,
    });
  }

  /** Dunning and collection flows over the period plus today's open receivables by dunning level. */
  getStatisticsDunning(params: AdminBillingStatisticsParams): Observable<BillingDunningStatistics> {
    let httpParams = new HttpParams();

    if (params.from) httpParams = httpParams.set('from', params.from);

    if (params.to) httpParams = httpParams.set('to', params.to);

    if (params.groupBy) httpParams = httpParams.set('groupBy', params.groupBy);

    if (params.userId) httpParams = httpParams.set('userId', params.userId);

    return this.http.get<BillingDunningStatistics>(`${this.apiUrl}/admin/billing/statistics/dunning`, {
      params: httpParams,
    });
  }

  listInvoices(params: AdminOpenOverdueListParams): Observable<PaginatedAdminInvoicesResponse> {
    return this.listOpenOverdue(params);
  }

  listUserSubscriptions(
    userId: string,
    params?: { limit?: number; offset?: number },
  ): Observable<SubscriptionResponse[]> {
    let httpParams = new HttpParams();

    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    return this.http.get<SubscriptionResponse[]>(`${this.apiUrl}/admin/billing/users/${userId}/subscriptions`, {
      params: httpParams,
    });
  }

  listSubscriptions(params: AdminSubscriptionsListParams): Observable<PaginatedAdminSubscriptionsResponse> {
    let httpParams = new HttpParams();

    if (params.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params.search) httpParams = httpParams.set('search', params.search);

    if (params.userId) httpParams = httpParams.set('userId', params.userId);

    return this.http.get<PaginatedAdminSubscriptionsResponse>(`${this.apiUrl}/admin/billing/subscriptions`, {
      params: httpParams,
    });
  }

  cancelSubscription(id: string): Observable<AdminSubscriptionListItem> {
    return this.http.post<AdminSubscriptionListItem>(`${this.apiUrl}/admin/billing/subscriptions/${id}/cancel`, {});
  }

  withdrawSubscription(id: string): Observable<AdminSubscriptionListItem> {
    return this.http.post<AdminSubscriptionListItem>(`${this.apiUrl}/admin/billing/subscriptions/${id}/withdraw`, {});
  }

  instantCancelSubscription(id: string): Observable<AdminSubscriptionListItem> {
    return this.http.post<AdminSubscriptionListItem>(
      `${this.apiUrl}/admin/billing/subscriptions/${id}/instant-cancel`,
      {},
    );
  }

  resumeSubscription(id: string): Observable<AdminSubscriptionListItem> {
    return this.http.post<AdminSubscriptionListItem>(`${this.apiUrl}/admin/billing/subscriptions/${id}/resume`, {});
  }

  /** Plan order with confirmation handling: start the subscription. */
  confirmSubscription(id: string): Observable<AdminSubscriptionListItem> {
    return this.http.post<AdminSubscriptionListItem>(`${this.apiUrl}/admin/billing/subscriptions/${id}/confirm`, {});
  }

  /** Plan order with confirmation handling: decline it (nothing was provisioned or billed). */
  declineSubscription(id: string, note?: string | null): Observable<AdminSubscriptionListItem> {
    return this.http.post<AdminSubscriptionListItem>(`${this.apiUrl}/admin/billing/subscriptions/${id}/decline`, {
      note: note ?? null,
    });
  }

  createManualInvoice(dto: CreateManualInvoiceDto): Observable<ManualInvoiceDetailResponse> {
    return this.http.post<ManualInvoiceDetailResponse>(`${this.apiUrl}/admin/billing/invoices/manual`, dto);
  }

  getManualInvoiceDetail(invoiceRefId: string): Observable<ManualInvoiceDetailResponse> {
    return this.http.get<ManualInvoiceDetailResponse>(`${this.apiUrl}/admin/billing/invoices/${invoiceRefId}`);
  }

  updateManualInvoice(invoiceRefId: string, dto: UpdateManualInvoiceDto): Observable<ManualInvoiceDetailResponse> {
    return this.http.post<ManualInvoiceDetailResponse>(`${this.apiUrl}/admin/billing/invoices/${invoiceRefId}`, dto);
  }

  issueManualInvoice(invoiceRefId: string, dto?: IssueManualInvoiceDto): Observable<ManualInvoiceDetailResponse> {
    return this.http.post<ManualInvoiceDetailResponse>(
      `${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/issue`,
      dto ?? {},
    );
  }

  deleteManualInvoice(invoiceRefId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/admin/billing/invoices/${invoiceRefId}`);
  }

  /** Invoice PDF, rendered by the spooler (the job and its file stay on the Spooler page). */
  downloadInvoicePdf(invoiceRefId: string): Observable<Blob> {
    return this.spoolInvoiceDocument(invoiceRefId, 'invoice');
  }

  /** Void document PDF, rendered by the spooler (the job and its file stay on the Spooler page). */
  downloadVoidDocumentPdf(invoiceRefId: string): Observable<Blob> {
    return this.spoolInvoiceDocument(invoiceRefId, 'void');
  }

  /** Effort report PDF of an invoice, rendered by the spooler (the job and its file stay on the Spooler page). */
  downloadEffortReportPdf(invoiceRefId: string): Observable<Blob> {
    return this.spoolInvoiceDocument(invoiceRefId, 'effort_report');
  }

  private spoolInvoiceDocument(invoiceRefId: string, variant: InvoiceSpoolDocumentVariant): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.apiUrl}/admin/billing/invoices/${invoiceRefId}/documents/spool`, { variant }),
    );
  }

  getCapabilities(): Observable<BillingCapabilitiesResponse> {
    return this.http.get<BillingCapabilitiesResponse>(`${this.apiUrl}/admin/billing/capabilities`);
  }

  previewTax(dto: TaxPreviewRequestDto = {}): Observable<TaxPreviewResponse> {
    return this.http.post<TaxPreviewResponse>(`${this.apiUrl}/admin/billing/tax/preview`, dto);
  }

  /** Global default payment / delivery terms (inherited when plans, offers or manual invoices leave them empty). */
  getDocumentTermsDefaults(): Observable<EffectiveDocumentTerms> {
    return this.http.get<EffectiveDocumentTerms>(`${this.apiUrl}/admin/billing/document-terms/defaults`);
  }

  listDatevExports(params: AdminDatevExportListParams): Observable<PaginatedAdminDatevExportsResponse> {
    let httpParams = new HttpParams();

    if (params.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    if (params.offset != null) httpParams = httpParams.set('offset', String(params.offset));

    if (params.year != null) httpParams = httpParams.set('year', String(params.year));

    if (params.scope) httpParams = httpParams.set('scope', params.scope);

    if (params.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

    if (params.viewTenantId?.trim()) httpParams = httpParams.set('viewTenantId', params.viewTenantId.trim());

    return this.http.get<PaginatedAdminDatevExportsResponse>(`${this.apiUrl}/admin/billing/datev-exports`, {
      params: httpParams,
    });
  }

  triggerDatevExport(dto: TriggerDatevExportDto): Observable<TriggerDatevExportResponse> {
    return this.http.post<TriggerDatevExportResponse>(`${this.apiUrl}/admin/billing/datev-exports`, dto);
  }

  /** DATEV export file, prepared by the spooler (the job and its file stay on the Spooler page). */
  downloadDatevExport(exportId: string, viewTenantId?: string): Observable<Blob> {
    const tenant = viewTenantId?.trim();

    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(
        `${this.apiUrl}/admin/billing/datev-exports/${exportId}/download/spool`,
        tenant ? { viewTenantId: tenant } : {},
      ),
    );
  }

  listAdminFiles(params: AdminFileManagerListParams): Observable<AdminFileManagerListResponse> {
    let httpParams = new HttpParams();

    if (params.path != null) httpParams = httpParams.set('path', params.path);

    if (params.view) httpParams = httpParams.set('view', params.view);

    if (params.viewTenantId?.trim()) httpParams = httpParams.set('viewTenantId', params.viewTenantId.trim());

    return this.http.get<AdminFileManagerListResponse>(`${this.apiUrl}/admin/billing/files`, {
      params: httpParams,
    });
  }

  verifyAdminFile(file: File): Observable<AdminFileVerifyResponse> {
    const formData = new FormData();

    formData.append('document', file, file.name);

    return this.http.post<AdminFileVerifyResponse>(`${this.apiUrl}/admin/billing/files/verify`, formData);
  }

  downloadAdminFile(params: AdminFileManagerListParams): Observable<Blob> {
    let httpParams = new HttpParams();

    if (params.path != null) httpParams = httpParams.set('path', params.path);

    if (params.view) httpParams = httpParams.set('view', params.view);

    if (params.viewTenantId?.trim()) httpParams = httpParams.set('viewTenantId', params.viewTenantId.trim());

    return this.http.get(`${this.apiUrl}/admin/billing/files/download`, {
      params: httpParams,
      responseType: 'blob',
    });
  }

  downloadAdminFileByDocumentId(documentId: string): Observable<{ blob: Blob; fileName: string }> {
    const httpParams = new HttpParams().set('documentId', documentId.trim());

    return this.http
      .get(`${this.apiUrl}/admin/billing/files/by-document-id`, {
        params: httpParams,
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((response) => {
          const disposition = response.headers.get('Content-Disposition') ?? '';
          const match = /filename="([^"]+)"/i.exec(disposition);
          const fileName = match?.[1]?.trim() || 'download';

          return { blob: response.body ?? new Blob(), fileName };
        }),
      );
  }

  downloadAdminFileArchive(params: AdminFileManagerListParams): Observable<Blob> {
    let httpParams = new HttpParams();

    if (params.path != null) httpParams = httpParams.set('path', params.path);

    if (params.view) httpParams = httpParams.set('view', params.view);

    if (params.viewTenantId?.trim()) httpParams = httpParams.set('viewTenantId', params.viewTenantId.trim());

    return this.http.get(`${this.apiUrl}/admin/billing/files/archive`, {
      params: httpParams,
      responseType: 'blob',
    });
  }

  /** One page of a subscription's meter entries (newest first) with the total. */
  listSubscriptionMeterEntries(
    subscriptionId: string,
    params: { limit: number; offset: number },
  ): Observable<PaginatedUsageMeterEntriesResponse> {
    const httpParams = new HttpParams().set('limit', String(params.limit)).set('offset', String(params.offset));

    return this.http.get<PaginatedUsageMeterEntriesResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/meter-entries`,
      { params: httpParams },
    );
  }

  createSubscriptionMeterEntry(
    subscriptionId: string,
    dto: CreateUsageMeterEntryDto,
  ): Observable<UsageMeterEntryResponse> {
    return this.http.post<UsageMeterEntryResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/meter-entries`,
      dto,
    );
  }

  updateSubscriptionMeterEntry(
    subscriptionId: string,
    entryId: string,
    dto: UpdateUsageMeterEntryDto,
  ): Observable<UsageMeterEntryResponse> {
    return this.http.post<UsageMeterEntryResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/meter-entries/${entryId}`,
      dto,
    );
  }

  deleteSubscriptionMeterEntry(subscriptionId: string, entryId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/meter-entries/${entryId}`,
    );
  }

  getAdminSubscriptionItemDetail(subscriptionId: string, itemId: string): Observable<SubscriptionItemDetailResponse> {
    return this.http.get<SubscriptionItemDetailResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}`,
    );
  }

  updateAdminSubscriptionItemDisplayName(
    subscriptionId: string,
    itemId: string,
    displayName: string | null,
  ): Observable<SubscriptionItemResponse> {
    return this.http.post<SubscriptionItemResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/display-name`,
      { displayName },
    );
  }

  getAdminSubscriptionItemServerInfo(subscriptionId: string, itemId: string): Observable<ServerInfoResponse> {
    return this.http.get<ServerInfoResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/server-info`,
    );
  }

  getAdminSubscriptionItemSshAccessKey(
    subscriptionId: string,
    itemId: string,
  ): Observable<SubscriptionSshAccessKeyResponse> {
    return this.http.get<SubscriptionSshAccessKeyResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/ssh-access-key`,
    );
  }

  startAdminSubscriptionItemServer(subscriptionId: string, itemId: string): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/actions/start`,
      {},
    );
  }

  stopAdminSubscriptionItemServer(subscriptionId: string, itemId: string): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/actions/stop`,
      {},
    );
  }

  restartAdminSubscriptionItemServer(subscriptionId: string, itemId: string): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/actions/restart`,
      {},
    );
  }

  /**
   * Suspends a deployed service (independent of dunning, e.g. abuse): the server is powered off where the provider
   * supports it and every customer action is rejected until an admin lifts the suspension.
   */
  suspendAdminSubscriptionItem(
    subscriptionId: string,
    itemId: string,
    dto: SuspendServiceDto = {},
  ): Observable<ServiceSuspensionResponse> {
    return this.http.post<ServiceSuspensionResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/actions/suspend`,
      dto,
    );
  }

  /** Lifts any suspension (admin or dunning) and restores the server's original power state. */
  unsuspendAdminSubscriptionItem(subscriptionId: string, itemId: string): Observable<ServiceSuspensionResponse> {
    return this.http.post<ServiceSuspensionResponse>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/actions/unsuspend`,
      {},
    );
  }

  /** Tries again to delete the server an ended service left at the provider. */
  retryAdminServerDeletion(subscriptionId: string, itemId: string): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/actions/retry-server-deletion`,
      {},
    );
  }

  /** The leftover server is already gone: ends the deletion retries without calling the provider. */
  markAdminServerDeleted(subscriptionId: string, itemId: string): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/actions/mark-server-deleted`,
      {},
    );
  }

  getAdminSubscriptionMeterHistory(
    subscriptionId: string,
    filters: MeterHistoryFilters,
  ): Observable<SubscriptionMeterHistory> {
    return this.http.get<SubscriptionMeterHistory>(
      `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/meters/history`,
      {
        params: {
          from: filters.from,
          to: filters.to,
          groupBy: filters.groupBy,
        },
      },
    );
  }
}
