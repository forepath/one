import { isIP } from 'node:net';

import type { ServiceRecord, SubscriptionRecord } from '@forepath/decabill/backend/util-contributor-host';

import { BACKUP_USABLE_STATUSES } from '../constants/backup-model.constants';
import type { BackupRunEntity } from '../entities/backup-run.entity';

export function backupServiceName(
  item: Pick<ServiceRecord, 'displayName' | 'hostname' | 'id'>,
  subscription?: Pick<SubscriptionRecord, 'number'> | null,
): string {
  return (item.displayName?.trim() || item.hostname?.trim() || subscription?.number || item.id).slice(0, 255);
}

/** Literal IP of the server snapshot only: a poisoned snapshot cannot name another host. */
export function publicIpOf(item: Pick<ServiceRecord, 'serverInfoSnapshot'>): string | null {
  const ip = item.serverInfoSnapshot?.['publicIp'];

  return typeof ip === 'string' && isIP(ip.trim()) !== 0 ? ip.trim() : null;
}

export function isUsableBackup(run: Pick<BackupRunEntity, 'status' | 'deleting'>): boolean {
  return !run.deleting && (BACKUP_USABLE_STATUSES as readonly string[]).includes(run.status);
}

export function isTruthy(value: unknown): boolean {
  return value === true || (typeof value === 'string' && ['true', '1', 'yes'].includes(value.trim().toLowerCase()));
}
