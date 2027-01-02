import { customerRecords, itemOf, type QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';

import {
  BACKUP_MODULE_KEY,
  BACKUP_NAVIGATION_ENTRY_ID,
  BACKUP_TARGETS_ENTRY_ID,
} from '../constants/backup-manager.constants';
import { BackupPlanEntity } from '../entities/backup-plan.entity';
import { BackupTargetEntity } from '../entities/backup-target.entity';

/** Backup plans and targets of the quick search: names only, never where a target is or how to sign in. */
export const BACKUP_QUICK_SEARCH: readonly QuickSearchSource[] = [
  ...customerRecords({
    type: `${BACKUP_MODULE_KEY}.plan`,
    page: BACKUP_NAVIGATION_ENTRY_ID,
    scope: 'backups',
    entity: BackupPlanEntity,
    alias: 'plan',
    select: { id: 'plan.id', title: 'plan.name', ...itemOf('plan') },
    columns: ['plan.name'],
    orderBy: 'plan.updated_at',
  }),
  ...customerRecords({
    type: `${BACKUP_MODULE_KEY}.target`,
    page: BACKUP_TARGETS_ENTRY_ID,
    scope: 'backups',
    entity: BackupTargetEntity,
    alias: 'target',
    select: { id: 'target.id', title: 'target.name' },
    columns: ['target.name'],
    orderBy: 'target.updated_at',
  }),
];
