import { createReducer, on } from '@ngrx/store';

import { BILLING_LIST_PAGE_SIZE, billingPageWindow } from '../../constants/list-paging.constants';
import type { AdminInvoiceListItem, InvoiceSettlementResponse } from '../../types/billing.types';

import {
  adminInvoiceManagerMarkPaid,
  adminInvoiceManagerMarkPaidFailure,
  adminInvoiceManagerMarkPaidSuccess,
  adminInvoiceManagerMarkUnpaid,
  adminInvoiceManagerMarkUnpaidFailure,
  adminInvoiceManagerMarkUnpaidSuccess,
  adminInvoiceManagerRefund,
  adminInvoiceManagerRefundFailure,
  adminInvoiceManagerRefundSuccess,
  adminInvoiceManagerSend,
  adminInvoiceManagerSendCreditNote,
  adminInvoiceManagerSendCreditNoteFailure,
  adminInvoiceManagerMarkSent,
  adminInvoiceManagerMarkSentFailure,
  adminInvoiceManagerMarkSentSuccess,
  adminInvoiceManagerSendCreditNoteSuccess,
  adminInvoiceManagerSendFailure,
  adminInvoiceManagerSendSuccess,
  adminInvoiceManagerVoid,
  adminInvoiceManagerVoidFailure,
  adminInvoiceManagerVoidSuccess,
  adminInvoiceManagerWriteOff,
  adminInvoiceManagerWriteOffFailure,
  adminInvoiceManagerWriteOffSuccess,
  createManualInvoice,
  createManualInvoiceFailure,
  createManualInvoiceSuccess,
  deleteManualInvoice,
  deleteManualInvoiceFailure,
  deleteManualInvoiceSuccess,
  issueManualInvoice,
  issueManualInvoiceFailure,
  issueManualInvoiceSuccess,
  loadAdminInvoiceManager,
  loadAdminInvoiceManagerFailure,
  loadAdminInvoiceManagerSuccess,
  loadAdminInvoiceSettlements,
  loadAdminInvoiceSettlementsFailure,
  loadAdminInvoiceSettlementsSuccess,
  updateManualInvoice,
  updateManualInvoiceFailure,
  updateManualInvoiceSuccess,
  clearAdminInvoiceManagerMutationError,
} from './admin-invoice-manager.actions';

export interface AdminInvoiceManagerState {
  invoices: AdminInvoiceListItem[];
  loading: boolean;
  creating: boolean;
  updating: boolean;
  issuing: boolean;
  deleting: boolean;
  actionLoading: boolean;
  /** Load failures of the list (page-level alert). */
  error: string | null;
  /** Failures of create / update / issue / delete / invoice actions (shown in the open dialog or as a toast). */
  mutationError: string | null;
  /** Replace-page paging: total of the server list, 1-based page and its size. */
  total: number;
  page: number;
  pageSize: number;
  search: string | null;
  userId: string | null;
  /** Settlement history (payments, credits, write-offs, refunds) of the invoice opened in the detail view. */
  settlementsInvoiceId: string | null;
  settlements: InvoiceSettlementResponse[];
  settlementsLoading: boolean;
}

export const initialAdminInvoiceManagerState: AdminInvoiceManagerState = {
  invoices: [],
  loading: false,
  creating: false,
  updating: false,
  issuing: false,
  deleting: false,
  actionLoading: false,
  error: null,
  mutationError: null,
  total: 0,
  page: 1,
  pageSize: BILLING_LIST_PAGE_SIZE,
  search: null,
  userId: null,
  settlementsInvoiceId: null,
  settlements: [],
  settlementsLoading: false,
};

function upsertInvoice(invoices: AdminInvoiceListItem[], invoice: AdminInvoiceListItem): AdminInvoiceListItem[] {
  const index = invoices.findIndex((item) => item.id === invoice.id);

  if (index === -1) {
    return [invoice, ...invoices];
  }

  const next = [...invoices];

  next[index] = invoice;

  return next;
}

function mapDetailToListItem(invoice: {
  id: string;
  subscriptionId?: string;
  invoiceNumber?: string | null;
  status?: string;
  balanceDue?: number;
  createdAt: string;
  dueDate?: string | null;
  userId: string;
  userEmail?: string;
  canPay?: boolean;
  canDownload?: boolean;
  canPreview?: boolean;
  canDownloadVoidDocument?: boolean;
  canDownloadEffortReport?: boolean;
  voidDocumentNumber?: string | null;
  sentAt?: string | null;
  voidDocumentSentAt?: string | null;
  canSend?: boolean;
  canSendCreditNote?: boolean;
}): AdminInvoiceListItem {
  return {
    id: invoice.id,
    subscriptionId: invoice.subscriptionId,
    invoiceNumber: invoice.invoiceNumber ?? undefined,
    status: invoice.status,
    balance: invoice.balanceDue,
    createdAt: invoice.createdAt,
    dueDate: invoice.dueDate ?? undefined,
    userId: invoice.userId,
    userEmail: invoice.userEmail,
    canPay: invoice.canPay ?? false,
    canDownload: invoice.canDownload ?? false,
    canPreview: invoice.canPreview ?? false,
    canDownloadVoidDocument: invoice.canDownloadVoidDocument,
    canDownloadEffortReport: invoice.canDownloadEffortReport,
    voidDocumentNumber: invoice.voidDocumentNumber ?? undefined,
    sentAt: invoice.sentAt ?? null,
    voidDocumentSentAt: invoice.voidDocumentSentAt ?? null,
    canSend: invoice.canSend ?? false,
    canSendCreditNote: invoice.canSendCreditNote ?? false,
  };
}

export const adminInvoiceManagerReducer = createReducer(
  initialAdminInvoiceManagerState,
  on(loadAdminInvoiceManager, (state, { search, userId, page, pageSize }) => {
    const window = billingPageWindow(page, pageSize ?? state.pageSize);

    return {
      ...state,
      loading: true,
      error: null,
      page: window.page,
      pageSize: window.pageSize,
      search: search?.trim() ? search.trim() : null,
      userId: userId ?? null,
    };
  }),
  on(loadAdminInvoiceManagerSuccess, (state, { invoices, total }) => ({
    ...state,
    invoices,
    total,
    loading: false,
    error: null,
  })),
  on(loadAdminInvoiceManagerFailure, (state, { error }) => ({
    ...state,
    invoices: [],
    total: 0,
    loading: false,
    error,
  })),
  on(createManualInvoice, (state) => ({ ...state, creating: true, mutationError: null })),
  on(createManualInvoiceSuccess, (state, { invoice }) => ({
    ...state,
    creating: false,
    invoices: upsertInvoice(state.invoices, mapDetailToListItem(invoice)),
  })),
  on(createManualInvoiceFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateManualInvoice, (state) => ({ ...state, updating: true, mutationError: null })),
  on(updateManualInvoiceSuccess, (state, { invoice }) => ({
    ...state,
    updating: false,
    invoices: upsertInvoice(state.invoices, mapDetailToListItem(invoice)),
  })),
  on(updateManualInvoiceFailure, (state, { error }) => ({ ...state, updating: false, mutationError: error })),
  on(issueManualInvoice, (state) => ({ ...state, issuing: true, mutationError: null })),
  on(issueManualInvoiceSuccess, (state, { invoice }) => ({
    ...state,
    issuing: false,
    invoices: upsertInvoice(state.invoices, mapDetailToListItem(invoice)),
  })),
  on(issueManualInvoiceFailure, (state, { error }) => ({ ...state, issuing: false, mutationError: error })),
  on(deleteManualInvoice, (state) => ({ ...state, deleting: true, mutationError: null })),
  on(deleteManualInvoiceSuccess, (state, { invoiceRefId }) => ({
    ...state,
    deleting: false,
    invoices: state.invoices.filter((invoice) => invoice.id !== invoiceRefId),
  })),
  on(deleteManualInvoiceFailure, (state, { error }) => ({ ...state, deleting: false, mutationError: error })),
  on(
    adminInvoiceManagerVoid,
    adminInvoiceManagerSend,
    adminInvoiceManagerSendCreditNote,
    adminInvoiceManagerMarkSent,
    adminInvoiceManagerMarkPaid,
    adminInvoiceManagerMarkUnpaid,
    adminInvoiceManagerWriteOff,
    adminInvoiceManagerRefund,
    (state) => ({
      ...state,
      actionLoading: true,
      mutationError: null,
    }),
  ),
  on(
    adminInvoiceManagerVoidSuccess,
    adminInvoiceManagerSendSuccess,
    adminInvoiceManagerSendCreditNoteSuccess,
    adminInvoiceManagerMarkSentSuccess,
    adminInvoiceManagerMarkPaidSuccess,
    adminInvoiceManagerMarkUnpaidSuccess,
    adminInvoiceManagerWriteOffSuccess,
    adminInvoiceManagerRefundSuccess,
    (state, { invoice }) => ({
      ...state,
      actionLoading: false,
      invoices: upsertInvoice(state.invoices, invoice),
    }),
  ),
  on(
    adminInvoiceManagerVoidFailure,
    adminInvoiceManagerSendFailure,
    adminInvoiceManagerSendCreditNoteFailure,
    adminInvoiceManagerMarkSentFailure,
    adminInvoiceManagerMarkPaidFailure,
    adminInvoiceManagerMarkUnpaidFailure,
    adminInvoiceManagerWriteOffFailure,
    adminInvoiceManagerRefundFailure,
    (state, { error }) => ({ ...state, actionLoading: false, mutationError: error }),
  ),
  on(loadAdminInvoiceSettlements, (state, { invoiceRefId }) => ({
    ...state,
    settlementsInvoiceId: invoiceRefId,
    settlements: state.settlementsInvoiceId === invoiceRefId ? state.settlements : [],
    settlementsLoading: true,
  })),
  on(loadAdminInvoiceSettlementsSuccess, (state, { invoiceRefId, settlements }) =>
    state.settlementsInvoiceId === invoiceRefId ? { ...state, settlements, settlementsLoading: false } : state,
  ),
  on(loadAdminInvoiceSettlementsFailure, (state, { invoiceRefId }) =>
    state.settlementsInvoiceId === invoiceRefId ? { ...state, settlements: [], settlementsLoading: false } : state,
  ),
  on(clearAdminInvoiceManagerMutationError, (state) => ({ ...state, mutationError: null })),
);
