import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs';

import { InvoicesService } from '../../services/invoices.service';
import type {
  CreateInvoiceDto,
  InvoiceDetailResponse,
  InvoiceResponse,
  InvoicesSummaryResponse,
} from '../../types/billing.types';

import {
  clearInvoices,
  createInvoice,
  initiatePayment,
  loadInvoiceDetails,
  loadHistoryInvoices,
  loadInvoices,
  loadInvoicesSummary as loadInvoicesSummaryAction,
  loadOpenOverdueInvoices,
} from './invoices.actions';
import {
  selectHasInvoicesBySubscriptionId,
  selectHistoryHasMore,
  selectHistoryList,
  selectHistoryListError,
  selectHistoryListLoading,
  selectInvoiceDetailByRefId,
  selectInvoiceDetailsLoading,
  selectInvoicesBySubscriptionId,
  selectInvoicesCountBySubscriptionId,
  selectInvoicesCreating,
  selectInvoicesError,
  selectInvoicesMutationError,
  selectInvoicesLoading,
  selectInvoicesLoadingAny,
  selectInvoicesSummary,
  selectInvoicesSummaryError,
  selectInvoicesSummaryLoading,
  selectOpenOverdueHasMore,
  selectOpenOverdueList,
  selectOpenOverdueListError,
  selectOpenOverdueListLoading,
  selectPayingInvoiceRefId,
} from './invoices.selectors';

@Injectable({
  providedIn: 'root',
})
export class InvoicesFacade {
  private readonly store = inject(Store);
  private readonly invoicesService = inject(InvoicesService);

  getInvoicesBySubscriptionId$(subscriptionId: string): Observable<InvoiceResponse[]> {
    return this.store.select(selectInvoicesBySubscriptionId(subscriptionId));
  }

  getInvoicesLoading$(): Observable<boolean> {
    return this.store.select(selectInvoicesLoading);
  }

  getInvoicesCreating$(): Observable<boolean> {
    return this.store.select(selectInvoicesCreating);
  }

  getInvoicesLoadingAny$(): Observable<boolean> {
    return this.store.select(selectInvoicesLoadingAny);
  }

  getInvoicesError$(): Observable<string | null> {
    return this.store.select(selectInvoicesError);
  }

  /** Failure of the last create / payment start (`getInvoicesError$` covers loads only). */
  getInvoicesMutationError$(): Observable<string | null> {
    return this.store.select(selectInvoicesMutationError);
  }

  getPayingInvoiceRefId$(): Observable<string | null> {
    return this.store.select(selectPayingInvoiceRefId);
  }

  getInvoiceDetailsLoading$(): Observable<boolean> {
    return this.store.select(selectInvoiceDetailsLoading);
  }

  getInvoiceDetail$(invoiceRefId: string): Observable<InvoiceDetailResponse | null> {
    return this.store.select(selectInvoiceDetailByRefId(invoiceRefId));
  }

  getInvoicesSummary$(): Observable<InvoicesSummaryResponse | null> {
    return this.store.select(selectInvoicesSummary);
  }

  getInvoicesSummaryLoading$(): Observable<boolean> {
    return this.store.select(selectInvoicesSummaryLoading);
  }

  getInvoicesSummaryError$(): Observable<string | null> {
    return this.store.select(selectInvoicesSummaryError);
  }

  loadInvoicesSummary(options?: { silent?: boolean }): void {
    this.store.dispatch(loadInvoicesSummaryAction(options?.silent === true));
  }

  getOpenOverdueList$(): Observable<InvoiceResponse[]> {
    return this.store.select(selectOpenOverdueList);
  }

  getOpenOverdueListLoading$(): Observable<boolean> {
    return this.store.select(selectOpenOverdueListLoading);
  }

  getOpenOverdueListError$(): Observable<string | null> {
    return this.store.select(selectOpenOverdueListError);
  }

  getOpenOverdueHasMore$(): Observable<boolean> {
    return this.store.select(selectOpenOverdueHasMore);
  }

  /** One page of the list (replace-page; page 1 by default; `silent` keeps the rows without a spinner). */
  loadOpenOverdueInvoices(options?: { silent?: boolean; search?: string; page?: number; pageSize?: number }): void {
    this.store.dispatch(
      loadOpenOverdueInvoices({
        silent: options?.silent === true,
        search: options?.search,
        page: options?.page,
        pageSize: options?.pageSize,
      }),
    );
  }

  getHistoryList$(): Observable<InvoiceResponse[]> {
    return this.store.select(selectHistoryList);
  }

  getHistoryListLoading$(): Observable<boolean> {
    return this.store.select(selectHistoryListLoading);
  }

  getHistoryListError$(): Observable<string | null> {
    return this.store.select(selectHistoryListError);
  }

  getHistoryHasMore$(): Observable<boolean> {
    return this.store.select(selectHistoryHasMore);
  }

  /** One page of the list (replace-page; page 1 by default; `silent` keeps the rows without a spinner). */
  loadHistoryInvoices(options?: { silent?: boolean; search?: string; page?: number; pageSize?: number }): void {
    this.store.dispatch(
      loadHistoryInvoices({
        silent: options?.silent === true,
        search: options?.search,
        page: options?.page,
        pageSize: options?.pageSize,
      }),
    );
  }

  getInvoicesCountBySubscriptionId$(subscriptionId: string): Observable<number> {
    return this.store.select(selectInvoicesCountBySubscriptionId(subscriptionId));
  }

  hasInvoicesBySubscriptionId$(subscriptionId: string): Observable<boolean> {
    return this.store.select(selectHasInvoicesBySubscriptionId(subscriptionId));
  }

  loadInvoices(subscriptionId: string, options?: { silent?: boolean }): void {
    this.store.dispatch(loadInvoices({ subscriptionId, silent: options?.silent === true }));
  }

  createInvoice(subscriptionId: string, dto?: CreateInvoiceDto): void {
    this.store.dispatch(createInvoice({ subscriptionId, dto }));
  }

  loadInvoiceDetails(subscriptionId: string | undefined, invoiceRefId: string, options?: { silent?: boolean }): void {
    this.store.dispatch(loadInvoiceDetails({ subscriptionId, invoiceRefId, silent: options?.silent === true }));
  }

  initiatePayment(subscriptionId: string | undefined, invoiceRefId: string): void {
    this.store.dispatch(initiatePayment({ subscriptionId, invoiceRefId }));
  }

  downloadInvoicePdf(subscriptionId: string | undefined, invoiceRefId: string): Observable<Blob> {
    return this.invoicesService.downloadInvoicePdf(subscriptionId, invoiceRefId);
  }

  downloadEinvoiceXml(invoiceRefId: string): Observable<Blob> {
    return this.invoicesService.downloadEinvoiceXml(invoiceRefId);
  }

  downloadVoidDocumentPdf(subscriptionId: string | undefined, invoiceRefId: string): Observable<Blob> {
    return this.invoicesService.downloadVoidDocumentPdf(subscriptionId, invoiceRefId);
  }

  downloadEffortReportPdf(subscriptionId: string | undefined, invoiceRefId: string): Observable<Blob> {
    return this.invoicesService.downloadEffortReportPdf(subscriptionId, invoiceRefId);
  }

  voidInvoice(subscriptionId: string, invoiceRefId: string): Observable<InvoiceResponse> {
    return this.invoicesService.voidInvoice(subscriptionId, invoiceRefId);
  }

  clearInvoices(): void {
    this.store.dispatch(clearInvoices());
  }
}
