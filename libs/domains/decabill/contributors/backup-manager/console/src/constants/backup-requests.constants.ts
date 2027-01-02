import type { BackupChangeKind, BackupValueName, BackupView } from '../types/backup-requests.types';

/** What is forgotten, and which changes nobody waits for any more, when a view closes. */
export const BACKUP_VIEWS: Readonly<
  Record<BackupView, { readonly values: readonly BackupValueName[]; readonly changes: readonly BackupChangeKind[] }>
> = {
  tab: { values: ['overview', 'planTargets'], changes: ['retrySetup', 'runPlan', 'deletePlan'] },
  planForm: { values: ['contentOptions'], changes: ['savePlan'] },
  recoveryKit: { values: [], changes: ['createRecoveryKit'] },
  history: { values: ['backups'], changes: ['cancelBackup', 'deleteBackup'] },
  restores: { values: ['restores'], changes: ['cancelRestore'] },
  details: { values: ['backup', 'restore'], changes: [] },
  restoreForm: { values: ['services', 'restorable', 'folder'], changes: ['startRestore'] },
  targets: { values: ['targets'], changes: ['setDefaultTarget', 'deleteTarget'] },
  targetForm: { values: [], changes: ['saveTarget'] },
  targetTest: { values: ['services'], changes: ['testTarget'] },
};
