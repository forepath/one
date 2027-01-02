import type { SpoolJob, SpoolJobStatus } from '@decabill/output-api';
import { createReducer, on } from '@ngrx/store';

import {
  cancelSpoolJob,
  changeSpoolJobFailure,
  changeSpoolJobSuccess,
  loadSpoolJobs,
  loadSpoolJobsFailure,
  loadSpoolJobsSuccess,
  retrySpoolJob,
} from './spool-jobs.actions';

export const SPOOL_JOBS_STATE = 'spoolJobs';

export interface SpoolJobsState {
  items: SpoolJob[];
  total: number;
  /** What was asked for last, so that live updates ask for the same page. */
  status: SpoolJobStatus | undefined;
  page: number;
  pageSize: number;
  loading: boolean;
  error: string | null;
  changing: boolean;
  changeError: string | null;
}

export const initialSpoolJobsState: SpoolJobsState = {
  items: [],
  total: 0,
  status: undefined,
  page: 1,
  pageSize: 25,
  loading: false,
  error: null,
  changing: false,
  changeError: null,
};

export const spoolJobsReducer = createReducer(
  initialSpoolJobsState,
  on(loadSpoolJobs, (state, { status, page, pageSize, isQuiet }) => ({
    ...state,
    status,
    page,
    pageSize,
    loading: isQuiet ? state.loading : true,
  })),
  on(loadSpoolJobsSuccess, (state, { items, total }) => ({ ...state, items, total, loading: false, error: null })),
  on(loadSpoolJobsFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(retrySpoolJob, cancelSpoolJob, (state) => ({ ...state, changing: true, changeError: null })),
  on(changeSpoolJobSuccess, (state) => ({ ...state, changing: false })),
  on(changeSpoolJobFailure, (state, { error }) => ({ ...state, changing: false, changeError: error })),
);
