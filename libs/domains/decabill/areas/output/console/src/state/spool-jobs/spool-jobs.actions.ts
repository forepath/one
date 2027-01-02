import type { SpoolJob, SpoolJobStatus } from '@decabill/output-api';
import { createAction, props } from '@ngrx/store';

/** `isQuiet` shows no loading indicator, for live updates. */
export const loadSpoolJobs = createAction(
  '[Spool Jobs] Load',
  props<{ status?: SpoolJobStatus; page: number; pageSize: number; isQuiet?: boolean }>(),
);
export const loadSpoolJobsSuccess = createAction(
  '[Spool Jobs] Load Success',
  props<{ items: SpoolJob[]; total: number }>(),
);
export const loadSpoolJobsFailure = createAction('[Spool Jobs] Load Failure', props<{ error: string }>());

export const retrySpoolJob = createAction('[Spool Jobs] Retry', props<{ id: string }>());
export const cancelSpoolJob = createAction('[Spool Jobs] Cancel', props<{ id: string }>());
export const changeSpoolJobSuccess = createAction('[Spool Jobs] Change Success');
export const changeSpoolJobFailure = createAction('[Spool Jobs] Change Failure', props<{ error: string }>());
