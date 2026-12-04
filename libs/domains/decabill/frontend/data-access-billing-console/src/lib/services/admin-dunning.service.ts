import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  CloseCollectionCaseDto,
  CollectionCase,
  CollectionCaseFileKind,
  CollectionCaseListParams,
  DunningCaseListParams,
  DunningLevelsView,
  DunningNotice,
  DunningNoticeDeliveryChoice,
  DunningOverview,
  InvoiceDunning,
  PaginatedCollectionCases,
  PaginatedDunningCases,
  PauseDunningDto,
  RecordCollectionPayoutDto,
  ReleaseDunningProposalsDto,
  ReleaseDunningProposalsResponse,
  SendDunningNoticeResponse,
  UpdateDunningLevelsDto,
} from '../types/dunning.types';
import type { SpoolJob } from '../types/spooler.types';

import { AdminSpoolerService } from './admin-spooler.service';

function toParams(params: object): HttpParams {
  let httpParams = new HttpParams();

  for (const [key, value] of Object.entries(params)) {
    const text = typeof value === 'string' ? value.trim() : value;

    if (text !== undefined && text !== null && text !== '') {
      httpParams = httpParams.set(key, key === 'search' ? String(text).slice(0, 200) : String(text));
    }
  }

  return httpParams;
}

/**
 * Dunning and collection administration (Administration → Dunning, admin invoices page): setup overview, levels,
 * cases and proposals, notices (issue, send, mark sent, PDF), pause / resume / waive, collection handover and the
 * collection cases (payouts, outcomes, notes, case files).
 */
@Injectable({
  providedIn: 'root',
})
export class AdminDunningService {
  private readonly http = inject(HttpClient);
  private readonly spooler = inject(AdminSpoolerService);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing`;
  }

  // ── Setup ────────────────────────────────────────────────────────────────

  getOverview(): Observable<DunningOverview> {
    return this.http.get<DunningOverview>(`${this.baseUrl}/dunning/overview`);
  }

  getLevels(): Observable<DunningLevelsView> {
    return this.http.get<DunningLevelsView>(`${this.baseUrl}/dunning/levels`);
  }

  replaceLevels(dto: UpdateDunningLevelsDto): Observable<DunningLevelsView> {
    return this.http.put<DunningLevelsView>(`${this.baseUrl}/dunning/levels`, dto);
  }

  /** Drops the tenant's own levels: the built-in defaults apply again. */
  resetLevels(): Observable<DunningLevelsView> {
    return this.http.delete<DunningLevelsView>(`${this.baseUrl}/dunning/levels`);
  }

  // ── Cases and proposals ──────────────────────────────────────────────────

  /** `view=due` lists the proposals (active cases whose next step is due). */
  listCases(params: DunningCaseListParams = {}): Observable<PaginatedDunningCases> {
    return this.http.get<PaginatedDunningCases>(`${this.baseUrl}/dunning/cases`, { params: toParams(params) });
  }

  /** Issues the next notice of every listed invoice (per-invoice results; failures do not stop the rest). */
  releaseProposals(dto: ReleaseDunningProposalsDto): Observable<ReleaseDunningProposalsResponse> {
    return this.http.post<ReleaseDunningProposalsResponse>(`${this.baseUrl}/dunning/release`, dto);
  }

  getInvoiceDunning(invoiceRefId: string): Observable<InvoiceDunning> {
    return this.http.get<InvoiceDunning>(`${this.baseUrl}/invoices/${invoiceRefId}/dunning`);
  }

  /**
   * Issues the next notice now; `none` issues without sending (send it as a letter or mark it sent afterwards).
   * `expectedLevel` (the level about to be issued) makes a repeated request fail instead of issuing a further level.
   */
  issueNotice(
    invoiceRefId: string,
    channel: DunningNoticeDeliveryChoice = 'email',
    expectedLevel?: number,
  ): Observable<InvoiceDunning> {
    return this.http.post<InvoiceDunning>(`${this.baseUrl}/invoices/${invoiceRefId}/dunning/notices`, {
      channel,
      ...(expectedLevel !== undefined ? { expectedLevel } : {}),
    });
  }

  pause(invoiceRefId: string, dto: PauseDunningDto = {}): Observable<InvoiceDunning> {
    return this.http.post<InvoiceDunning>(`${this.baseUrl}/invoices/${invoiceRefId}/dunning/pause`, dto);
  }

  resume(invoiceRefId: string): Observable<InvoiceDunning> {
    return this.http.post<InvoiceDunning>(`${this.baseUrl}/invoices/${invoiceRefId}/dunning/resume`, {});
  }

  waiveCharges(invoiceRefId: string, note?: string): Observable<InvoiceDunning> {
    return this.http.post<InvoiceDunning>(
      `${this.baseUrl}/invoices/${invoiceRefId}/dunning/waive`,
      note ? { note } : {},
    );
  }

  /** Excludes a customer from dunning (or includes them again). */
  setCustomerBlocked(userId: string, blocked: boolean): Observable<{ userId: string; dunningBlocked: boolean }> {
    return this.http.put<{ userId: string; dunningBlocked: boolean }>(
      `${this.baseUrl}/dunning/customers/${userId}/block`,
      { blocked },
    );
  }

  // ── Notices ──────────────────────────────────────────────────────────────

  /** Emails an issued, unsent notice (spooled). */
  sendNoticeEmail(noticeId: string): Observable<SendDunningNoticeResponse> {
    return this.http.post<SendDunningNoticeResponse>(`${this.baseUrl}/dunning/notices/${noticeId}/send`, {});
  }

  /** Sends an issued, unsent notice as a physical letter (spooled; needs a postal provider). */
  sendNoticeLetter(noticeId: string): Observable<SendDunningNoticeResponse> {
    return this.http.post<SendDunningNoticeResponse>(`${this.baseUrl}/dunning/notices/${noticeId}/send-letter`, {});
  }

  /** Records a delivery made outside Decabill (ISO date of sending; default now). */
  markNoticeSent(noticeId: string, sentAt?: string): Observable<DunningNotice> {
    return this.http.post<DunningNotice>(
      `${this.baseUrl}/dunning/notices/${noticeId}/mark-sent`,
      sentAt ? { sentAt } : {},
    );
  }

  /** Notice PDF, rendered by the spooler (the job and its file stay on the Spooler page). */
  downloadNoticePdf(noticeId: string): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.baseUrl}/dunning/notices/${noticeId}/pdf/spool`, {}),
    );
  }

  // ── Collection ───────────────────────────────────────────────────────────

  listCollectionCases(params: CollectionCaseListParams = {}): Observable<PaginatedCollectionCases> {
    return this.http.get<PaginatedCollectionCases>(`${this.baseUrl}/collection/cases`, { params: toParams(params) });
  }

  getCollectionCase(caseId: string): Observable<CollectionCase> {
    return this.http.get<CollectionCase>(`${this.baseUrl}/collection/cases/${caseId}`);
  }

  /** Hands the invoice over to the tenant's collection provider (requires a passed notice deadline). */
  handOver(invoiceRefId: string): Observable<CollectionCase> {
    return this.http.post<CollectionCase>(`${this.baseUrl}/invoices/${invoiceRefId}/collection/handover`, {});
  }

  retrySubmission(caseId: string): Observable<CollectionCase> {
    return this.http.post<CollectionCase>(`${this.baseUrl}/collection/cases/${caseId}/retry`, {});
  }

  recordPayout(caseId: string, dto: RecordCollectionPayoutDto): Observable<CollectionCase> {
    return this.http.post<CollectionCase>(`${this.baseUrl}/collection/cases/${caseId}/payouts`, dto);
  }

  close(caseId: string, dto: CloseCollectionCaseDto): Observable<CollectionCase> {
    return this.http.post<CollectionCase>(`${this.baseUrl}/collection/cases/${caseId}/close`, dto);
  }

  addNote(caseId: string, note: string): Observable<CollectionCase> {
    return this.http.post<CollectionCase>(`${this.baseUrl}/collection/cases/${caseId}/notes`, { note });
  }

  /** Collection case file (PDF or JSON), prepared by the spooler (the job and its file stay on the Spooler page). */
  downloadCaseFile(caseId: string, kind: CollectionCaseFileKind = 'pdf'): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.baseUrl}/collection/cases/${caseId}/file/spool`, { kind }),
    );
  }
}
