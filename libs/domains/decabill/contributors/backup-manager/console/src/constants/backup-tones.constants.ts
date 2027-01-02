import type { BackupPlanState, BackupRestoreStatus, BackupTone } from '../types/backup-manager.types';

export const PLAN_STATE_TONES: Record<BackupPlanState, BackupTone> = {
  ok: 'success',
  waiting_target: 'warning',
  disabled: 'neutral',
  never_run: 'info',
  failed: 'danger',
  overdue: 'warning',
  running: 'info',
};

export const STATUS_TONES: Record<BackupRestoreStatus, BackupTone> = {
  waiting: 'info',
  queued: 'info',
  running: 'info',
  finishing: 'info',
  succeeded: 'success',
  warning: 'warning',
  failed: 'danger',
  canceled: 'neutral',
};
