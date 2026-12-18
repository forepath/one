import { createReducer, on } from '@ngrx/store';

import { BILLING_LIST_PAGE_SIZE, billingPageWindow } from '../../constants/list-paging.constants';
import type { BillingAuditLogResponse } from '../../types/billing.types';
import type { AdminOfferListItem, OfferStatisticsResponse } from '../../types/offers.types';

import {
  issueAdminOfferHeldInvoice,
  rescheduleAdminOfferHeldInvoice,
  sendAdminOfferConfirmation,
  sendAdminOfferConfirmationFailure,
  sendAdminOfferConfirmationSuccess,
  updateAdminOfferHeldInvoiceFailure,
  updateAdminOfferHeldInvoiceSuccess,
  acceptAdminOffer,
  acceptAdminOfferFailure,
  acceptAdminOfferSuccess,
  declineAdminOffer,
  declineAdminOfferFailure,
  declineAdminOfferSuccess,
  archiveAdminOffer,
  archiveAdminOfferFailure,
  archiveAdminOfferSuccess,
  createAdminOffer,
  createAdminOfferFailure,
  createAdminOfferSuccess,
  deleteAdminOffer,
  deleteAdminOfferFailure,
  deleteAdminOfferSuccess,
  loadAdminOfferAuditLogs,
  loadAdminOfferAuditLogsFailure,
  loadAdminOfferAuditLogsSuccess,
  loadAdminOfferStatistics,
  loadAdminOfferStatisticsFailure,
  loadAdminOfferStatisticsSuccess,
  loadAdminOffers,
  loadAdminOffersFailure,
  loadAdminOffersSuccess,
  revokeAdminOffer,
  revokeAdminOfferFailure,
  revokeAdminOfferSuccess,
  sendAdminOffer,
  sendAdminOfferFailure,
  markAdminOfferSent,
  markAdminOfferSentFailure,
  markAdminOfferSentSuccess,
  sendAdminOfferSuccess,
  updateAdminOffer,
  updateAdminOfferFailure,
  updateAdminOfferSuccess,
} from './admin-offers.actions';

export interface AdminOffersState {
  offers: AdminOfferListItem[];
  /** Replace-page paging: server total, 1-based page and its size. */
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  creating: boolean;
  updating: boolean;
  deleting: boolean;
  archiving: boolean;
  sending: boolean;
  revoking: boolean;
  /** Recording the customer's answer (accept / decline). */
  responding: boolean;
  /** Issuing or rescheduling an invoice held for an accepted offer. */
  invoicing: boolean;
  error: string | null;
  search: string | null;
  userId: string | null;
  statistics: OfferStatisticsResponse | null;
  statisticsLoading: boolean;
  statisticsError: string | null;
  auditLogsByOffer: Record<string, BillingAuditLogResponse[]>;
  auditLogsTotalByOffer: Record<string, number>;
  auditLogsOffsetByOffer: Record<string, number>;
  auditLogsLoading: boolean;
  auditLogsError: string | null;
}

export const initialAdminOffersState: AdminOffersState = {
  offers: [],
  total: 0,
  page: 1,
  pageSize: BILLING_LIST_PAGE_SIZE,
  loading: false,
  creating: false,
  updating: false,
  deleting: false,
  archiving: false,
  sending: false,
  revoking: false,
  responding: false,
  invoicing: false,
  error: null,
  search: null,
  userId: null,
  statistics: null,
  statisticsLoading: false,
  statisticsError: null,
  auditLogsByOffer: {},
  auditLogsTotalByOffer: {},
  auditLogsOffsetByOffer: {},
  auditLogsLoading: false,
  auditLogsError: null,
};

function upsertOffer(offers: AdminOfferListItem[], offer: AdminOfferListItem): AdminOfferListItem[] {
  const index = offers.findIndex((item) => item.id === offer.id);

  if (index === -1) {
    return [offer, ...offers];
  }

  const next = [...offers];

  next[index] = offer;

  return next;
}

export const adminOffersReducer = createReducer(
  initialAdminOffersState,
  on(loadAdminOffers, (state, { search, userId, page, pageSize }) => {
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
  on(loadAdminOffersSuccess, (state, { offers, total }) => ({
    ...state,
    offers,
    total,
    loading: false,
    error: null,
  })),
  on(loadAdminOffersFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error,
  })),
  on(loadAdminOfferStatistics, (state) => ({
    ...state,
    statisticsLoading: true,
    statisticsError: null,
  })),
  on(loadAdminOfferStatisticsSuccess, (state, { statistics }) => ({
    ...state,
    statistics,
    statisticsLoading: false,
    statisticsError: null,
  })),
  on(loadAdminOfferStatisticsFailure, (state, { error }) => ({
    ...state,
    statisticsLoading: false,
    statisticsError: error,
  })),
  on(createAdminOffer, (state) => ({ ...state, creating: true, error: null })),
  on(createAdminOfferSuccess, (state, { offer }) => ({
    ...state,
    creating: false,
    offers: upsertOffer(state.offers, offer),
  })),
  on(createAdminOfferFailure, (state, { error }) => ({ ...state, creating: false, error })),
  on(updateAdminOffer, (state) => ({ ...state, updating: true, error: null })),
  on(updateAdminOfferSuccess, (state, { offer }) => ({
    ...state,
    updating: false,
    offers: upsertOffer(state.offers, offer),
  })),
  on(updateAdminOfferFailure, (state, { error }) => ({ ...state, updating: false, error })),
  on(deleteAdminOffer, (state) => ({ ...state, deleting: true, error: null })),
  on(deleteAdminOfferSuccess, (state, { id }) => ({
    ...state,
    deleting: false,
    offers: state.offers.filter((offer) => offer.id !== id),
  })),
  on(deleteAdminOfferFailure, (state, { error }) => ({ ...state, deleting: false, error })),
  on(archiveAdminOffer, (state) => ({ ...state, archiving: true, error: null })),
  on(archiveAdminOfferSuccess, (state, { offer }) => ({
    ...state,
    archiving: false,
    offers: upsertOffer(state.offers, offer),
  })),
  on(archiveAdminOfferFailure, (state, { error }) => ({ ...state, archiving: false, error })),
  on(sendAdminOffer, markAdminOfferSent, sendAdminOfferConfirmation, (state) => ({
    ...state,
    sending: true,
    error: null,
  })),
  on(sendAdminOfferSuccess, markAdminOfferSentSuccess, sendAdminOfferConfirmationSuccess, (state, { offer }) => ({
    ...state,
    sending: false,
    offers: upsertOffer(state.offers, offer),
  })),
  on(sendAdminOfferFailure, markAdminOfferSentFailure, sendAdminOfferConfirmationFailure, (state, { error }) => ({
    ...state,
    sending: false,
    error,
  })),
  on(issueAdminOfferHeldInvoice, rescheduleAdminOfferHeldInvoice, (state) => ({
    ...state,
    invoicing: true,
    error: null,
  })),
  on(updateAdminOfferHeldInvoiceSuccess, (state, { offer }) => ({
    ...state,
    invoicing: false,
    offers: upsertOffer(state.offers, offer),
  })),
  on(updateAdminOfferHeldInvoiceFailure, (state, { error }) => ({ ...state, invoicing: false, error })),
  on(revokeAdminOffer, (state) => ({ ...state, revoking: true, error: null })),
  on(revokeAdminOfferSuccess, (state, { offer }) => ({
    ...state,
    revoking: false,
    offers: upsertOffer(state.offers, offer),
  })),
  on(revokeAdminOfferFailure, (state, { error }) => ({ ...state, revoking: false, error })),
  on(acceptAdminOffer, declineAdminOffer, (state) => ({ ...state, responding: true, error: null })),
  on(acceptAdminOfferSuccess, declineAdminOfferSuccess, (state, { offer }) => ({
    ...state,
    responding: false,
    offers: upsertOffer(state.offers, offer),
  })),
  on(acceptAdminOfferFailure, declineAdminOfferFailure, (state, { error }) => ({ ...state, responding: false, error })),
  on(loadAdminOfferAuditLogs, (state) => ({
    ...state,
    auditLogsLoading: true,
    auditLogsError: null,
  })),
  on(loadAdminOfferAuditLogsSuccess, (state, { offerId, items, total, offset }) => ({
    ...state,
    auditLogsLoading: false,
    auditLogsByOffer: { ...state.auditLogsByOffer, [offerId]: items },
    auditLogsTotalByOffer: { ...state.auditLogsTotalByOffer, [offerId]: total },
    auditLogsOffsetByOffer: { ...state.auditLogsOffsetByOffer, [offerId]: offset },
  })),
  on(loadAdminOfferAuditLogsFailure, (state, { error }) => ({
    ...state,
    auditLogsLoading: false,
    auditLogsError: error,
  })),
);
