import { createReducer, on } from '@ngrx/store';

import type {
  UpdateManagerHistoryEntry,
  UpdateManagerOverview,
  UpdateManagerRun,
  UpdateManagerRunDetail,
  UpdateManagerSelection,
} from '../../types/update-manager.types';

import {
  clearActionError,
  clearUpdateManager,
  enterUpdateManager,
  loadHistory,
  loadHistoryFailure,
  loadHistorySuccess,
  loadOverview,
  loadOverviewFailure,
  loadOverviewSuccess,
  loadRunDetail,
  loadRunDetailFailure,
  loadRunDetailSuccess,
  loadRuns,
  loadRunsFailure,
  loadRunsSuccess,
  pollRunSuccess,
  reboot,
  rebootScheduled,
  select,
  startTask,
  taskFailure,
  taskStarted,
} from './update-manager.actions';

export interface UpdateManagerState {
  subscriptionId: string | null;
  itemId: string | null;
  adminMode: boolean;
  overview: UpdateManagerOverview | null;
  runs: UpdateManagerRun[];
  history: UpdateManagerHistoryEntry[] | null;
  selected: UpdateManagerSelection | null;
  runDetail: UpdateManagerRunDetail | null;
  loadingOverview: boolean;
  loadingRuns: boolean;
  loadingHistory: boolean;
  loadingRunDetail: boolean;
  /** Key of the task being started (button spinner). */
  pendingAction: string | null;
  /** Failure of the last task start / reboot (the tab shows it as a toast and clears it). */
  actionError: string | null;
  /** Load failure of the opened run (shown inline in the run section). */
  runDetailError: string | null;
  historyError: string | null;
  /** When the requested reboot happens. */
  rebootScheduledAt: string | null;
  error: string | null;
}

export const initialUpdateManagerState: UpdateManagerState = {
  subscriptionId: null,
  itemId: null,
  adminMode: false,
  overview: null,
  runs: [],
  history: null,
  selected: null,
  runDetail: null,
  loadingOverview: false,
  loadingRuns: false,
  loadingHistory: false,
  loadingRunDetail: false,
  pendingAction: null,
  actionError: null,
  runDetailError: null,
  historyError: null,
  rebootScheduledAt: null,
  error: null,
};

/** Replaces a run in the list (or adds it on top) without the log tail. */
function upsertRun(runs: UpdateManagerRun[], run: UpdateManagerRun): UpdateManagerRun[] {
  const plain: UpdateManagerRun = { ...run };

  delete (plain as Partial<UpdateManagerRunDetail>).logTail;
  const index = runs.findIndex((entry) => entry.id === run.id);

  if (index < 0) {
    return [plain, ...runs];
  }

  return runs.map((entry, position) => (position === index ? plain : entry));
}

export const updateManagerReducer = createReducer(
  initialUpdateManagerState,
  on(enterUpdateManager, (_state, { subscriptionId, itemId, adminMode }) => ({
    ...initialUpdateManagerState,
    subscriptionId,
    itemId,
    adminMode: !!adminMode,
  })),
  on(clearUpdateManager, () => initialUpdateManagerState),
  on(loadOverview, (state, { silent }) => ({ ...state, loadingOverview: !silent, error: silent ? state.error : null })),
  on(loadOverviewSuccess, (state, { overview }) => ({ ...state, overview, loadingOverview: false, error: null })),
  on(loadOverviewFailure, (state, { error }) => ({ ...state, loadingOverview: false, error })),
  on(loadRuns, (state, { silent }) => ({ ...state, loadingRuns: !silent })),
  on(loadRunsSuccess, (state, { runs }) => ({ ...state, runs, loadingRuns: false })),
  on(loadRunsFailure, (state) => ({ ...state, loadingRuns: false })),
  on(loadHistory, (state) => ({ ...state, loadingHistory: true, historyError: null })),
  on(loadHistorySuccess, (state, { entries }) => ({ ...state, history: entries, loadingHistory: false })),
  on(loadHistoryFailure, (state, { error }) => ({ ...state, history: [], loadingHistory: false, historyError: error })),
  on(select, (state, { selection }) => ({
    ...state,
    selected: selection,
    runDetail: selection?.type === 'run' && state.runDetail?.id === selection.id ? state.runDetail : null,
    runDetailError: null,
  })),
  on(loadRunDetail, (state) => ({ ...state, loadingRunDetail: true })),
  on(loadRunDetailSuccess, (state, { run }) => ({
    ...state,
    runDetail: state.selected?.type === 'run' && state.selected.id === run.id ? run : state.runDetail,
    runs: upsertRun(state.runs, run),
    loadingRunDetail: false,
    runDetailError: null,
  })),
  on(loadRunDetailFailure, (state, { error }) => ({ ...state, loadingRunDetail: false, runDetailError: error })),
  on(pollRunSuccess, (state, { run }) => ({
    ...state,
    runDetail: state.runDetail?.id === run.id ? run : state.runDetail,
    runs: upsertRun(state.runs, run),
    overview:
      state.overview && run.status !== 'running' && state.overview.activeRun?.id === run.id
        ? { ...state.overview, activeRun: null, tooling: { ...state.overview.tooling, installing: false } }
        : state.overview,
  })),
  on(startTask, reboot, (state, action) => ({
    ...state,
    pendingAction: 'key' in action ? action.key : 'reboot',
    actionError: null,
  })),
  on(taskStarted, (state, { run }) => ({
    ...state,
    pendingAction: null,
    runs: upsertRun(state.runs, run),
    selected: { type: 'run', id: run.id } as UpdateManagerSelection,
    runDetail: { ...run, logTail: '' },
    overview: state.overview
      ? {
          ...state.overview,
          activeRun: run,
          tooling: { ...state.overview.tooling, installing: run.action === 'install-tooling' },
        }
      : state.overview,
  })),
  on(rebootScheduled, (state, { scheduledAt }) => ({ ...state, pendingAction: null, rebootScheduledAt: scheduledAt })),
  on(taskFailure, (state, { error }) => ({ ...state, pendingAction: null, actionError: error })),
  on(clearActionError, (state) => ({ ...state, actionError: null })),
);
