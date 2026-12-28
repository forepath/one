import { BackupPlanEntity } from './backup-plan.entity';
import { BackupRestoreEntity } from './backup-restore.entity';
import { BackupRunEntity } from './backup-run.entity';
import { BackupSetEntity } from './backup-set.entity';
import { BackupTargetEntity } from './backup-target.entity';

export const BACKUP_ENTITIES = [
  BackupTargetEntity,
  BackupPlanEntity,
  BackupSetEntity,
  BackupRunEntity,
  BackupRestoreEntity,
];
