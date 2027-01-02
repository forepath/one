import type { EmailLanguage } from '@forepath/decabill/backend/util-contributor-host';

import { BACKUP_ERROR_LABELS } from '../constants/backup-error-labels.constants';
import type { BackupErrorCode } from '../types/backup-model.types';

/** Reason in an email. */
export function backupErrorLabel(code: BackupErrorCode, language: EmailLanguage): string {
  return (BACKUP_ERROR_LABELS[code] ?? BACKUP_ERROR_LABELS.backup_failed)[language];
}
