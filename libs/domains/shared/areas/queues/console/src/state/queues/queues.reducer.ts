import type { QueueJobDetails, QueueJobList, QueueSchedule, QueuesOverview } from '@forepath/queues-api';
import { createReducer, on } from '@ngrx/store';

import type { QueueJobQuery } from '../../types/queue-job-query.types';

import { QueuesActions } from './queues.actions';

export const QUEUES_STATE = 'queues';

export interface QueuesState {
  overview: QueuesOverview | null;
  schedules: QueueSchedule[] | null;
  query: QueueJobQuery | null;
  jobs: QueueJobList | null;
  job: QueueJobDetails | null;
  isLoadingJobs: boolean;
  isStarting: boolean;
  error: string | null;
}

export const INITIAL_QUEUES_STATE: QueuesState = {
  overview: null,
  schedules: null,
  query: null,
  jobs: null,
  job: null,
  isLoadingJobs: false,
  isStarting: false,
  error: null,
};

export const queuesReducer = createReducer<QueuesState>(
  INITIAL_QUEUES_STATE,
  on(QueuesActions.loadOverviewSuccess, (state, { overview }) => ({ ...state, overview, error: null })),
  on(QueuesActions.loadSchedulesSuccess, (state, { schedules }) => ({ ...state, schedules, error: null })),
  // The old rows stay until the new ones are there, unless they belong to another queue
  on(QueuesActions.loadJobs, (state, { query }) => ({
    ...state,
    query,
    jobs: state.query?.queue === query.queue ? state.jobs : null,
    isLoadingJobs: true,
  })),
  on(QueuesActions.loadJobsSuccess, (state, { jobs }) => ({ ...state, jobs, isLoadingJobs: false, error: null })),
  on(QueuesActions.loadJobSuccess, (state, { job }) => ({ ...state, job })),
  on(QueuesActions.closeJob, (state) => ({ ...state, job: null })),
  on(QueuesActions.loadFailure, (state, { error }) => ({ ...state, isLoadingJobs: false, error })),
  on(QueuesActions.retryJob, QueuesActions.runSchedule, (state) => ({ ...state, isStarting: true })),
  on(QueuesActions.retryJobSuccess, (state) => ({ ...state, isStarting: false, job: null })),
  on(QueuesActions.runScheduleSuccess, QueuesActions.startFailure, (state) => ({ ...state, isStarting: false })),
);
