import type { BackupValueName, BackupValues } from '../types/backup-requests.types';

import { isOpenStatus } from './backup-status.utils';

/** The server still works on something that is shown, so the value has to be read again. */
export function needsPolling(name: BackupValueName, value: BackupValues[BackupValueName]): boolean {
  switch (name) {
    case 'overview': {
      const { toolsStatus, plans } = value as BackupValues['overview'];

      return toolsStatus === 'installing' || plans.some((plan) => plan.state === 'running');
    }

    case 'backups':
      return (value as BackupValues['backups']).items.some((row) => isOpenStatus(row.status) || row.deleting);
    case 'restores':
      return (value as BackupValues['restores']).items.some((row) => isOpenStatus(row.status));
    case 'backup':
    case 'restore':
      return isOpenStatus((value as BackupValues['backup'] | BackupValues['restore']).status);
    default:
      return false;
  }
}
