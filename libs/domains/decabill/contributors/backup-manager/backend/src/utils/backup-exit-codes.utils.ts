import { BACKUP_EXIT_CODES } from '../constants/backup-model.constants';
import type { BackupErrorCode } from '../types/backup-model.types';

export function backupExitCode(code: BackupErrorCode): number {
  const entry = Object.entries(BACKUP_EXIT_CODES).find(([, value]) => value === code);

  if (!entry) throw new Error(`No exit code for ${code}`);

  return Number(entry[0]);
}

export function backupErrorOfExit(code: number | null, fallback: BackupErrorCode): BackupErrorCode {
  return (code !== null && BACKUP_EXIT_CODES[code]) || fallback;
}
