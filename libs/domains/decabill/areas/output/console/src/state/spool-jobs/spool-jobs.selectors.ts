import { createFeatureSelector, createSelector } from '@ngrx/store';

import { SPOOL_JOBS_STATE, type SpoolJobsState } from './spool-jobs.reducer';

export const selectSpoolJobsState = createFeatureSelector<SpoolJobsState>(SPOOL_JOBS_STATE);

export const selectSpoolJobs = createSelector(selectSpoolJobsState, ({ items }) => items);
export const selectSpoolJobsTotal = createSelector(selectSpoolJobsState, ({ total }) => total);
export const selectSpoolJobsLoading = createSelector(selectSpoolJobsState, ({ loading }) => loading);
export const selectSpoolJobsError = createSelector(selectSpoolJobsState, ({ error }) => error);
export const selectSpoolJobsChanging = createSelector(selectSpoolJobsState, ({ changing }) => changing);
export const selectSpoolJobsChangeError = createSelector(selectSpoolJobsState, ({ changeError }) => changeError);
/** Loads the same page again. */
export const selectSpoolJobsPage = createSelector(selectSpoolJobsState, ({ status, page, pageSize }) => ({
  status,
  page,
  pageSize,
}));
