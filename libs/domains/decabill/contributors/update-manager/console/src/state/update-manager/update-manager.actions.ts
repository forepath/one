import { createAction, props } from '@ngrx/store';

import type {
  UpdateManagerHistoryEntry,
  UpdateManagerOverview,
  UpdateManagerRun,
  UpdateManagerRunDetail,
  UpdateManagerSelection,
  UpdateManagerTaskRequest,
} from '../../types/update-manager.types';

export const enterUpdateManager = createAction(
  '[Update Manager] Enter',
  props<{ subscriptionId: string; itemId: string; adminMode?: boolean }>(),
);
export const clearUpdateManager = createAction('[Update Manager] Clear');

/** Reads the package state from the host (`silent`: triggered by the console itself, e.g. after a task). */
export const loadOverview = createAction('[Update Manager] Load Overview', props<{ silent?: boolean }>());
export const loadOverviewSuccess = createAction(
  '[Update Manager] Load Overview Success',
  props<{ overview: UpdateManagerOverview }>(),
);
export const loadOverviewFailure = createAction('[Update Manager] Load Overview Failure', props<{ error: string }>());

export const loadRuns = createAction('[Update Manager] Load Runs', props<{ silent?: boolean }>());
export const loadRunsSuccess = createAction(
  '[Update Manager] Load Runs Success',
  props<{ runs: UpdateManagerRun[] }>(),
);
export const loadRunsFailure = createAction('[Update Manager] Load Runs Failure', props<{ error: string }>());

export const loadHistory = createAction('[Update Manager] Load History');
export const loadHistorySuccess = createAction(
  '[Update Manager] Load History Success',
  props<{ entries: UpdateManagerHistoryEntry[] }>(),
);
export const loadHistoryFailure = createAction('[Update Manager] Load History Failure', props<{ error: string }>());

/** Opens a package manager or an update task of the list (null: back to the list). */
export const select = createAction('[Update Manager] Select', props<{ selection: UpdateManagerSelection | null }>());

export const loadRunDetail = createAction('[Update Manager] Load Run Detail', props<{ runId: string }>());
export const loadRunDetailSuccess = createAction(
  '[Update Manager] Load Run Detail Success',
  props<{ run: UpdateManagerRunDetail }>(),
);
export const loadRunDetailFailure = createAction(
  '[Update Manager] Load Run Detail Failure',
  props<{ error: string }>(),
);

/** Background check of a running task (updates its row and the open detail). */
export const pollRun = createAction('[Update Manager] Poll Run', props<{ runId: string }>());
export const pollRunSuccess = createAction(
  '[Update Manager] Poll Run Success',
  props<{ run: UpdateManagerRunDetail }>(),
);
export const pollRunFailure = createAction('[Update Manager] Poll Run Failure', props<{ runId: string }>());

/** Starts a task on the host (`key`: what the console shows as pending). */
export const startTask = createAction(
  '[Update Manager] Start Task',
  props<{ key: string; request: UpdateManagerTaskRequest }>(),
);
export const taskStarted = createAction('[Update Manager] Task Started', props<{ run: UpdateManagerRun }>());
export const taskFailure = createAction('[Update Manager] Task Failure', props<{ error: string }>());

export const reboot = createAction('[Update Manager] Reboot');
export const rebootScheduled = createAction('[Update Manager] Reboot Scheduled', props<{ scheduledAt: string }>());

export const clearActionError = createAction('[Update Manager] Clear Action Error');
