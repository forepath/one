import type { Backup, BackupRestoreStatus } from '../types/backup-manager.types';

/** A backup or restore that has not ended yet. */
export function isOpenStatus(status: BackupRestoreStatus): boolean {
  return ['waiting', 'queued', 'running', 'finishing'].includes(status);
}

/** Something can be restored from it. */
export function isUsableBackup(backup: Pick<Backup, 'status' | 'deleting'>): boolean {
  return !backup.deleting && (backup.status === 'succeeded' || backup.status === 'warning');
}
