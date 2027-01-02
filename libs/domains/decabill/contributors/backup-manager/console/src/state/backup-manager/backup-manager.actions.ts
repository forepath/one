import { createAction, props } from '@ngrx/store';

import type {
  BackupChange,
  BackupChangeFailure,
  BackupChangeKind,
  BackupChangeResults,
  BackupLoadOptions,
  BackupRequest,
  BackupValues,
  BackupView,
} from '../../types/backup-requests.types';

export const load = createAction('[Backup Manager] Load', props<{ request: BackupRequest } & BackupLoadOptions>());
export const loadSuccess = createAction(
  '[Backup Manager] Load Success',
  props<{ request: BackupRequest; value: BackupValues[keyof BackupValues] }>(),
);
export const loadFailure = createAction(
  '[Backup Manager] Load Failure',
  props<{ request: BackupRequest; error: string }>(),
);

export const change = createAction('[Backup Manager] Change', props<{ change: BackupChange }>());
export const changeSuccess = createAction(
  '[Backup Manager] Change Success',
  props<{ kind: BackupChangeKind; result: BackupChangeResults[BackupChangeKind] }>(),
);
export const changeFailure = createAction('[Backup Manager] Change Failure', props<{ failure: BackupChangeFailure }>());

/** Ends the requests of a page, tab or dialog and forgets its values. */
export const closeView = createAction('[Backup Manager] Close View', props<{ view: BackupView }>());
