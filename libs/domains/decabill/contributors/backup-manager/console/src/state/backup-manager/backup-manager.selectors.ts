import { createFeatureSelector, createSelector, type MemoizedSelector } from '@ngrx/store';

import { BACKUP_MODULE_KEY } from '../../constants/backup-manager.constants';
import type { BackupChangeKind, BackupValueName, BackupValues } from '../../types/backup-requests.types';

import type { BackupManagerState } from './backup-manager.reducer';

export const selectBackupManagerState = createFeatureSelector<BackupManagerState>(BACKUP_MODULE_KEY);

export const selectBackupValue = <Name extends BackupValueName>(
  name: Name,
): MemoizedSelector<object, BackupValues[Name] | null> =>
  createSelector(
    selectBackupManagerState,
    ({ values }) => (values[name]?.value as BackupValues[Name] | undefined) ?? null,
  );

export const selectBackupLoading = (name: BackupValueName): MemoizedSelector<object, boolean> =>
  createSelector(selectBackupManagerState, ({ values }) => values[name]?.loading ?? false);

export const selectBackupError = (name: BackupValueName): MemoizedSelector<object, string | null> =>
  createSelector(selectBackupManagerState, ({ values }) => values[name]?.error ?? null);

export const selectBackupBusy = (kind: BackupChangeKind): MemoizedSelector<object, boolean> =>
  createSelector(selectBackupManagerState, ({ busy }) => busy.includes(kind));
