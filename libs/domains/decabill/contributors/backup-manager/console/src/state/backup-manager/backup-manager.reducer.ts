import { createReducer, on } from '@ngrx/store';

import { BACKUP_VIEWS } from '../../constants/backup-requests.constants';
import type { BackupChangeKind, BackupValueName, BackupValues } from '../../types/backup-requests.types';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './backup-manager.actions';

export interface BackupLoaded<T> {
  value: T | null;
  loading: boolean;
  error: string | null;
}

export interface BackupManagerState {
  values: { [Name in BackupValueName]?: BackupLoaded<BackupValues[Name]> };
  /** Changes that the server has not answered yet. */
  busy: readonly BackupChangeKind[];
}

export const initialBackupManagerState: BackupManagerState = { values: {}, busy: [] };

const NOT_LOADED: BackupLoaded<never> = { value: null, loading: false, error: null };

function withValue(
  state: BackupManagerState,
  name: BackupValueName,
  next: Partial<BackupLoaded<BackupValues[BackupValueName]>>,
): BackupManagerState {
  return { ...state, values: { ...state.values, [name]: { ...NOT_LOADED, ...state.values[name], ...next } } };
}

const without = (busy: readonly BackupChangeKind[], kinds: readonly BackupChangeKind[]): BackupChangeKind[] =>
  busy.filter((kind) => !kinds.includes(kind));

export const backupManagerReducer = createReducer(
  initialBackupManagerState,
  // An error stays until the next answer.
  on(load, (state, { request, reset }) =>
    withValue(state, request.kind, { loading: true, ...(reset ? { value: null, error: null } : {}) }),
  ),
  on(loadSuccess, (state, { request, value }) =>
    withValue(state, request.kind, { value, loading: false, error: null }),
  ),
  on(loadFailure, (state, { request, error }) => withValue(state, request.kind, { loading: false, error })),
  on(change, (state, { change: { kind } }) => ({ ...state, busy: [...without(state.busy, [kind]), kind] })),
  on(changeSuccess, (state, { kind }) => ({ ...state, busy: without(state.busy, [kind]) })),
  on(changeFailure, (state, { failure: { kind } }) => ({ ...state, busy: without(state.busy, [kind]) })),
  on(closeView, (state, { view }) => {
    const { values, changes } = BACKUP_VIEWS[view];

    return {
      values: Object.fromEntries(
        Object.entries(state.values).filter(([name]) => !values.includes(name as BackupValueName)),
      ),
      busy: without(state.busy, changes),
    };
  }),
);
