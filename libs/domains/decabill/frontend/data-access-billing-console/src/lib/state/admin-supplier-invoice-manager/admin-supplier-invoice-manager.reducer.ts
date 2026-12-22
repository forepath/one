import { createReducer, on } from '@ngrx/store';

import { BILLING_LIST_PAGE_SIZE, billingPageWindow } from '../../constants/list-paging.constants';
import type {
  AdminSupplierInvoiceListItem,
  SupplierExpenseSummaryResponse,
  SupplierInvoiceParsePreviewResponse,
} from '../../types/suppliers.types';

import {
  adminSupplierInvoiceManagerMarkPaid,
  adminSupplierInvoiceManagerMarkPaidFailure,
  adminSupplierInvoiceManagerMarkPaidSuccess,
  adminSupplierInvoiceManagerMarkUnpaid,
  adminSupplierInvoiceManagerMarkUnpaidFailure,
  adminSupplierInvoiceManagerMarkUnpaidSuccess,
  adminSupplierInvoiceManagerVoid,
  adminSupplierInvoiceManagerVoidFailure,
  adminSupplierInvoiceManagerVoidSuccess,
  clearSupplierInvoiceParsePreview,
  createSupplierInvoice,
  createSupplierInvoiceFailure,
  createSupplierInvoiceSuccess,
  deleteSupplierInvoice,
  deleteSupplierInvoiceFailure,
  deleteSupplierInvoiceSuccess,
  issueSupplierInvoice,
  issueSupplierInvoiceFailure,
  issueSupplierInvoiceSuccess,
  loadAdminSupplierInvoiceManager,
  loadAdminSupplierInvoiceManagerFailure,
  loadAdminSupplierInvoiceManagerSuccess,
  loadAdminSupplierInvoiceSummary,
  loadAdminSupplierInvoiceSummaryFailure,
  loadAdminSupplierInvoiceSummarySuccess,
  parseSupplierInvoiceDocument,
  parseSupplierInvoiceDocumentFailure,
  parseSupplierInvoiceDocumentSuccess,
  updateSupplierInvoice,
  updateSupplierInvoiceFailure,
  updateSupplierInvoiceSuccess,
  clearAdminSupplierInvoiceManagerMutationError,
} from './admin-supplier-invoice-manager.actions';

export interface AdminSupplierInvoiceManagerState {
  summary: SupplierExpenseSummaryResponse | null;
  summaryLoading: boolean;
  summaryError: string | null;
  invoices: AdminSupplierInvoiceListItem[];
  loading: boolean;
  creating: boolean;
  updating: boolean;
  issuing: boolean;
  deleting: boolean;
  parsing: boolean;
  parsePreview: SupplierInvoiceParsePreviewResponse | null;
  parseError: string | null;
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
  status: string | null;
  /** Only invoices of this supplier profile (embedded list of a supplier profile). */
  supplierId: string | null;
}

export const initialAdminSupplierInvoiceManagerState: AdminSupplierInvoiceManagerState = {
  summary: null,
  summaryLoading: false,
  summaryError: null,
  invoices: [],
  loading: false,
  creating: false,
  updating: false,
  issuing: false,
  deleting: false,
  parsing: false,
  parsePreview: null,
  parseError: null,
  actionLoading: false,
  error: null,
  mutationError: null,
  total: 0,
  page: 1,
  pageSize: BILLING_LIST_PAGE_SIZE,
  search: null,
  status: null,
  supplierId: null,
};

function upsertInvoice(
  invoices: AdminSupplierInvoiceListItem[],
  invoice: AdminSupplierInvoiceListItem,
): AdminSupplierInvoiceListItem[] {
  const index = invoices.findIndex((item) => item.id === invoice.id);

  if (index === -1) {
    return [invoice, ...invoices];
  }

  const next = [...invoices];

  next[index] = invoice;

  return next;
}

export const adminSupplierInvoiceManagerReducer = createReducer(
  initialAdminSupplierInvoiceManagerState,
  on(loadAdminSupplierInvoiceSummary, (state) => ({
    ...state,
    summaryLoading: true,
    summaryError: null,
  })),
  on(loadAdminSupplierInvoiceSummarySuccess, (state, { summary }) => ({
    ...state,
    summary,
    summaryLoading: false,
    summaryError: null,
  })),
  on(loadAdminSupplierInvoiceSummaryFailure, (state, { error }) => ({
    ...state,
    summaryLoading: false,
    summaryError: error,
  })),
  on(loadAdminSupplierInvoiceManager, (state, { search, status, supplierId, page, pageSize }) => {
    const window = billingPageWindow(page, pageSize ?? state.pageSize);

    return {
      ...state,
      loading: true,
      error: null,
      page: window.page,
      pageSize: window.pageSize,
      search: search?.trim() ? search.trim() : null,
      status: status?.trim() ? status.trim() : null,
      supplierId: supplierId ?? null,
    };
  }),
  on(loadAdminSupplierInvoiceManagerSuccess, (state, { invoices, total }) => ({
    ...state,
    invoices,
    total,
    loading: false,
    error: null,
  })),
  on(loadAdminSupplierInvoiceManagerFailure, (state, { error }) => ({
    ...state,
    invoices: [],
    total: 0,
    loading: false,
    error,
  })),
  on(parseSupplierInvoiceDocument, (state) => ({
    ...state,
    parsing: true,
    parseError: null,
  })),
  on(parseSupplierInvoiceDocumentSuccess, (state, { preview }) => ({
    ...state,
    parsing: false,
    parsePreview: preview,
    parseError: null,
  })),
  on(parseSupplierInvoiceDocumentFailure, (state, { error }) => ({
    ...state,
    parsing: false,
    parseError: error,
  })),
  on(clearSupplierInvoiceParsePreview, (state) => ({
    ...state,
    parsePreview: null,
    parseError: null,
  })),
  on(createSupplierInvoice, (state) => ({ ...state, creating: true, mutationError: null })),
  on(createSupplierInvoiceSuccess, (state, { invoice }) => ({
    ...state,
    creating: false,
    invoices: upsertInvoice(state.invoices, invoice),
  })),
  on(createSupplierInvoiceFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateSupplierInvoice, (state) => ({ ...state, updating: true, mutationError: null })),
  on(updateSupplierInvoiceSuccess, (state, { invoice }) => ({
    ...state,
    updating: false,
    invoices: upsertInvoice(state.invoices, invoice),
  })),
  on(updateSupplierInvoiceFailure, (state, { error }) => ({ ...state, updating: false, mutationError: error })),
  on(issueSupplierInvoice, (state) => ({ ...state, issuing: true, mutationError: null })),
  on(issueSupplierInvoiceSuccess, (state, { invoice }) => ({
    ...state,
    issuing: false,
    invoices: upsertInvoice(state.invoices, invoice),
  })),
  on(issueSupplierInvoiceFailure, (state, { error }) => ({ ...state, issuing: false, mutationError: error })),
  on(deleteSupplierInvoice, (state) => ({ ...state, deleting: true, mutationError: null })),
  on(deleteSupplierInvoiceSuccess, (state, { invoiceId }) => ({
    ...state,
    deleting: false,
    invoices: state.invoices.filter((invoice) => invoice.id !== invoiceId),
  })),
  on(deleteSupplierInvoiceFailure, (state, { error }) => ({ ...state, deleting: false, mutationError: error })),
  on(
    adminSupplierInvoiceManagerVoid,
    adminSupplierInvoiceManagerMarkPaid,
    adminSupplierInvoiceManagerMarkUnpaid,
    (state) => ({
      ...state,
      actionLoading: true,
      mutationError: null,
    }),
  ),
  on(
    adminSupplierInvoiceManagerVoidSuccess,
    adminSupplierInvoiceManagerMarkPaidSuccess,
    adminSupplierInvoiceManagerMarkUnpaidSuccess,
    (state, { invoice }) => ({
      ...state,
      actionLoading: false,
      invoices: upsertInvoice(state.invoices, invoice),
    }),
  ),
  on(
    adminSupplierInvoiceManagerVoidFailure,
    adminSupplierInvoiceManagerMarkPaidFailure,
    adminSupplierInvoiceManagerMarkUnpaidFailure,
    (state, { error }) => ({ ...state, actionLoading: false, mutationError: error }),
  ),
  on(clearAdminSupplierInvoiceManagerMutationError, (state) => ({ ...state, mutationError: null })),
);
