import { Injectable } from '@nestjs/common';

import type { BackupRestoreEntity } from '../../entities/backup-restore.entity';
import { BackupRestoresRepository } from '../../repositories/backup-restores.repository';
import type { BackupErrorCode } from '../../types/backup-model.types';
import type { BackupHostResult } from '../../types/backup-results.types';
import { BackupEventsService } from '../backup-events.service';

/** Stores how a restore ended and reports it. */
@Injectable()
export class BackupRestoreResultsService {
  constructor(
    private readonly restores: BackupRestoresRepository,
    private readonly events: BackupEventsService,
  ) {}

  async finish(restore: BackupRestoreEntity, result: BackupHostResult): Promise<void> {
    const failed = result.finishedCode !== null && result.finishedCode !== 0;
    const data: Partial<BackupRestoreEntity> = {
      status: failed ? 'failed' : result.warnings.length > 0 ? 'warning' : 'succeeded',
      error: failed ? 'restore_failed' : null,
      warnings: result.warnings,
      log: result.log,
      finishedAt: new Date(),
    };

    if (!(await this.restores.transition(restore.id, restore.status, data))) return;

    this.events.restoreFinished(Object.assign(restore, data));
  }

  async fail(restore: BackupRestoreEntity, error: BackupErrorCode, result?: BackupHostResult): Promise<void> {
    const data: Partial<BackupRestoreEntity> = {
      status: 'failed',
      error,
      finishedAt: new Date(),
      ...(result ? { log: result.log, warnings: result.warnings } : {}),
    };

    if (!(await this.restores.transition(restore.id, restore.status, data))) return;

    this.events.restoreFinished(Object.assign(restore, data));
  }
}
