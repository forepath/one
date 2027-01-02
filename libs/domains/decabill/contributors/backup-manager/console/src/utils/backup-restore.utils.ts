import type { BackupDetail, BackupRestoreScope } from '../types/backup-manager.types';

/** What a backup offers to restore. */
export function restoreScopes(backup: BackupDetail): BackupRestoreScope[] {
  return [
    ...(backup.contents.entireServer ? (['server'] as const) : []),
    'files',
    ...(backup.projects.length > 0 ? (['projects'] as const) : []),
    ...(backup.volumes.length > 0 ? (['volumes'] as const) : []),
    ...(backup.dumps.length > 0 ? (['dump'] as const) : []),
  ];
}

export function parentFolder(path: string): string {
  return path.replace(/\/[^/]*$/, '') || '/';
}
