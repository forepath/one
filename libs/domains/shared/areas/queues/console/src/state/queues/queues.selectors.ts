import { createFeatureSelector, createSelector } from '@ngrx/store';

import { findProblems } from '../../utils/queue-problems.utils';

import { QUEUES_STATE, type QueuesState } from './queues.reducer';

const selectQueuesState = createFeatureSelector<QueuesState>(QUEUES_STATE);

export const selectOverview = createSelector(selectQueuesState, ({ overview }) => overview);
/** Why jobs wait without anyone working on them. */
export const selectProblems = createSelector(selectOverview, (overview) => findProblems(overview));
export const selectSchedules = createSelector(selectQueuesState, ({ schedules }) => schedules);
export const selectJobQuery = createSelector(selectQueuesState, ({ query }) => query);
export const selectJobs = createSelector(selectQueuesState, ({ jobs }) => jobs);
export const selectJob = createSelector(selectQueuesState, ({ job }) => job);
export const selectIsLoadingJobs = createSelector(selectQueuesState, ({ isLoadingJobs }) => isLoadingJobs);
export const selectIsStarting = createSelector(selectQueuesState, ({ isStarting }) => isStarting);
export const selectQueuesError = createSelector(selectQueuesState, ({ error }) => error);
