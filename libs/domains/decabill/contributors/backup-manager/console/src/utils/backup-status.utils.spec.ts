import type { Backup, BackupRestoreStatus } from '../types/backup-manager.types';

import { isOpenStatus, isUsableBackup } from './backup-status.utils';

describe('backup status', () => {
  it('knows what has not ended yet', () => {
    const all: BackupRestoreStatus[] = [
      'queued',
      'waiting',
      'running',
      'finishing',
      'succeeded',
      'warning',
      'failed',
      'canceled',
    ];

    expect(all.filter(isOpenStatus)).toEqual(['queued', 'waiting', 'running', 'finishing']);
  });

  it('restores only from finished backups that stay', () => {
    const usable = (backup: Partial<Backup>): boolean => isUsableBackup(backup as Backup);

    expect(usable({ status: 'succeeded', deleting: false })).toBe(true);
    expect(usable({ status: 'warning', deleting: false })).toBe(true);
    expect(usable({ status: 'succeeded', deleting: true })).toBe(false);
    expect(usable({ status: 'failed', deleting: false })).toBe(false);
  });
});
