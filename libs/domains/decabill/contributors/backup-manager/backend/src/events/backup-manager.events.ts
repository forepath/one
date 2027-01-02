import { event, eventKey } from '@forepath/shared/backend/util-contributors';

import { BACKUP_FAILED_EMAIL, BACKUP_OVERDUE_EMAIL } from '../constants/backup-emails.constants';
import {
  BackupOverduePayload,
  BackupPayload,
  BackupRestorePayload,
  BackupTargetMissingPayload,
} from '../dto/backup-events.dto';

const ACCESS = { scope: 'backups:read', webhook: true } as const;
const SERVICE = ['subscriptionId', 'itemId'] as const;
const BACKUP = [...SERVICE, 'backupId', 'serviceName', 'planId', 'planName'] as const;
const RESTORE = [...SERVICE, 'restoreId', 'backupId', 'serviceName', 'scope'] as const;
/** A plan that does not work. It ends with the next backup of the plan. */
const problemKey = eventKey('backup.problem', 'planId');

export const BACKUP_EVENTS = [
  // Nightly successes stay quiet, they only end an open problem. A backup started by hand is seen in the console.
  event('backup.completed', {
    ...ACCESS,
    payload: BackupPayload,
    notice: { audience: 'customer', severity: () => null, params: BACKUP, resolves: problemKey },
  }),
  event('backup.failed', {
    ...ACCESS,
    payload: BackupPayload,
    notice: {
      audience: 'customer',
      severity: 'danger',
      params: [...BACKUP, 'errorCode'],
      resolveKey: problemKey,
    },
    email: BACKUP_FAILED_EMAIL,
  }),
  event('backup.overdue', {
    ...ACCESS,
    payload: BackupOverduePayload,
    notice: {
      audience: 'customer',
      severity: 'warning',
      params: [...SERVICE, 'serviceName', 'planId', 'planName', 'lastSuccessAt'],
      resolveKey: problemKey,
    },
    email: BACKUP_OVERDUE_EMAIL,
  }),
  event('backup_restore.completed', {
    ...ACCESS,
    payload: BackupRestorePayload,
    notice: { audience: 'customer', severity: 'success', params: RESTORE },
  }),
  event('backup_restore.failed', {
    ...ACCESS,
    payload: BackupRestorePayload,
    notice: { audience: 'customer', severity: 'danger', params: [...RESTORE, 'errorCode'] },
  }),
  event('backup_target.missing', {
    ...ACCESS,
    payload: BackupTargetMissingPayload,
    notice: { audience: 'customer', severity: 'warning', params: [...SERVICE, 'serviceName'] },
  }),
];
