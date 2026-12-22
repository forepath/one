import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { InvoicesState } from './invoices.reducer';

export const selectInvoicesState = createFeatureSelector<InvoicesState>('invoices');

export const selectInvoicesEntities = createSelector(selectInvoicesState, (state) => state.entities);

export const selectInvoicesLoading = createSelector(selectInvoicesState, (state) => state.loading);

export const selectInvoicesCreating = createSelector(selectInvoicesState, (state) => state.creating);

export const selectPayingInvoiceRefId = createSelector(selectInvoicesState, (state) => state.payingInvoiceRefId);

export const selectInvoiceDetailsLoading = createSelector(selectInvoicesState, (state) => state.detailsLoading);

export const selectInvoiceDetailByRefId = (invoiceRefId: string) =>
  createSelector(selectInvoicesState, (state) => state.invoiceDetails[invoiceRefId] ?? null);

export const selectInvoicesSummary = createSelector(selectInvoicesState, (state) => state.summary);
export const selectInvoicesSummaryLoading = createSelector(selectInvoicesState, (state) => state.summaryLoading);
export const selectInvoicesSummaryError = createSelector(selectInvoicesState, (state) => state.summaryError);

export const selectOpenOverdueList = createSelector(selectInvoicesState, (state) => state.openOverdueList);
export const selectOpenOverdueListLoading = createSelector(
  selectInvoicesState,
  (state) => state.openOverdueListLoading,
);
export const selectOpenOverdueListError = createSelector(selectInvoicesState, (state) => state.openOverdueListError);

export const selectOpenOverdueHasMore = createSelector(selectInvoicesState, (state) => state.openOverdueHasMore);

export const selectHistoryList = createSelector(selectInvoicesState, (state) => state.historyList);
export const selectHistoryListLoading = createSelector(selectInvoicesState, (state) => state.historyListLoading);
export const selectHistoryListError = createSelector(selectInvoicesState, (state) => state.historyListError);

export const selectInvoicesError = createSelector(selectInvoicesState, (state) => state.error);

export const selectInvoicesMutationError = createSelector(selectInvoicesState, (state) => state.mutationError);

export const selectInvoicesLoadingAny = createSelector(
  selectInvoicesLoading,
  selectInvoicesCreating,
  (loading, creating) => loading || creating,
);

export const selectInvoicesBySubscriptionId = (subscriptionId: string) =>
  createSelector(selectInvoicesEntities, (entities) => entities[subscriptionId] ?? []);

export const selectInvoicesCountBySubscriptionId = (subscriptionId: string) =>
  createSelector(selectInvoicesBySubscriptionId(subscriptionId), (invoices) => invoices.length);

export const selectHasInvoicesBySubscriptionId = (subscriptionId: string) =>
  createSelector(selectInvoicesBySubscriptionId(subscriptionId), (invoices) => invoices.length > 0);
export const selectHistoryHasMore = createSelector(selectInvoicesState, (state) => state.historyHasMore);
