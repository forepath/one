import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { ProjectTimeEntriesState } from './project-time-entries.reducer';

export const selectProjectTimeEntriesState = createFeatureSelector<ProjectTimeEntriesState>('projectTimeEntries');

export const selectProjectTimeEntries = createSelector(selectProjectTimeEntriesState, (s) => s.entries);
export const selectProjectTimeEntriesLoading = createSelector(selectProjectTimeEntriesState, (s) => s.loading);
export const selectProjectTimeEntriesSaving = createSelector(selectProjectTimeEntriesState, (s) => s.saving);
export const selectProjectTimeEntriesError = createSelector(selectProjectTimeEntriesState, (s) => s.error);
export const selectProjectTimeEntriesMutationError = createSelector(
  selectProjectTimeEntriesState,
  (s) => s.mutationError,
);
export const selectProjectTimeEntriesTotal = createSelector(selectProjectTimeEntriesState, (s) => s.total);
export const selectProjectTimeEntriesPage = createSelector(selectProjectTimeEntriesState, (s) => s.page);
export const selectProjectTimeEntriesPageSize = createSelector(selectProjectTimeEntriesState, (s) => s.pageSize);

export const selectUnbilledProjectTimeEntries = createSelector(selectProjectTimeEntries, (entries) =>
  entries.filter((e) => !e.invoiceId),
);

export const selectProjectTicketTimeEntriesScope = createSelector(selectProjectTimeEntriesState, (s) => s.ticketScope);

export const selectProjectTicketTimeEntries = createSelector(selectProjectTicketTimeEntriesScope, (s) => s.entries);

export const selectProjectTicketTimeEntriesLoading = createSelector(
  selectProjectTicketTimeEntriesScope,
  (s) => s.loading,
);

export const selectProjectTicketTimeEntriesError = createSelector(selectProjectTicketTimeEntriesScope, (s) => s.error);
export const selectProjectTicketTimeEntriesTotal = createSelector(selectProjectTicketTimeEntriesScope, (s) => s.total);
export const selectProjectTicketTimeEntriesPage = createSelector(selectProjectTicketTimeEntriesScope, (s) => s.page);
export const selectProjectTicketTimeEntriesPageSize = createSelector(
  selectProjectTicketTimeEntriesScope,
  (s) => s.pageSize,
);
