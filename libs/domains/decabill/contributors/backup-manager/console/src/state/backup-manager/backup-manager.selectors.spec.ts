import { OVERVIEW } from '../../testing/backup-manager.testing';

import type { BackupManagerState } from './backup-manager.reducer';
import {
  selectBackupBusy,
  selectBackupError,
  selectBackupLoading,
  selectBackupValue,
} from './backup-manager.selectors';

describe('backup-manager selectors', () => {
  const state: BackupManagerState = {
    values: { overview: { value: OVERVIEW, loading: true, error: 'Down' } },
    busy: ['savePlan'],
  };

  it('reads a value with its state', () => {
    expect(selectBackupValue('overview').projector(state)).toBe(OVERVIEW);
    expect(selectBackupLoading('overview').projector(state)).toBe(true);
    expect(selectBackupError('overview').projector(state)).toBe('Down');
  });

  it('has nothing for a value that was never asked for', () => {
    expect(selectBackupValue('targets').projector(state)).toBeNull();
    expect(selectBackupLoading('targets').projector(state)).toBe(false);
    expect(selectBackupError('targets').projector(state)).toBeNull();
  });

  it('knows which change is under way', () => {
    expect(selectBackupBusy('savePlan').projector(state)).toBe(true);
    expect(selectBackupBusy('runPlan').projector(state)).toBe(false);
  });
});
