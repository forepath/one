import { Injectable, Logger } from '@nestjs/common';

import { BACKUP_SETTINGS } from '../../constants/backup-manager.settings';
import { FINISH_TIMEOUT_MS, HOUR_MS, UNKNOWN_GRACE_MS } from '../../constants/backup-worker.constants';
import type { BackupRestoreEntity } from '../../entities/backup-restore.entity';
import { BackupRestoresRepository } from '../../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../../repositories/backup-runs.repository';
import { backupErrorOfExit } from '../../utils/backup-exit-codes.utils';
import { eachInParallel } from '../../utils/backup-parallel.utils';
import { BackupAccessService } from '../backup-access.service';

import { BackupHostTasksService } from './backup-host-tasks.service';
import { BackupRestoreResultsService } from './backup-restore-results.service';

/** Looks after restores: the safety backup before, the work on the server and its restart. */
@Injectable()
export class BackupRestoreFollowerService {
  private readonly logger = new Logger(BackupRestoreFollowerService.name);

  constructor(
    private readonly runs: BackupRunsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly access: BackupAccessService,
    private readonly hostTasks: BackupHostTasksService,
    private readonly restoreResults: BackupRestoreResultsService,
  ) {}

  async followAll(now: Date): Promise<void> {
    await eachInParallel(
      await this.restores.listOpen(),
      async (restore) => {
        if (restore.status === 'waiting') return await this.followSafetyBackup(restore);

        if (restore.status !== 'running' && restore.status !== 'finishing') return;

        const context = await this.access.find(restore.subscriptionId, restore.subscriptionItemId);
        const age = now.getTime() - (restore.startedAt ?? restore.queuedAt).getTime();

        if (!context) return await this.restoreResults.fail(restore, 'interrupted');

        const result = await this.hostTasks.readResult(context.item, restore.id);

        if (restore.status === 'finishing') {
          if (result && result.finishedCode !== null) return await this.restoreResults.finish(restore, result);

          // startedAt is moved to the restart when the server goes down.
          if (age > FINISH_TIMEOUT_MS) await this.restoreResults.fail(restore, 'timeout', result ?? undefined);

          return;
        }

        if (age > BACKUP_SETTINGS.values.maxHours * HOUR_MS) {
          await this.hostTasks.stop(restore.subscriptionId, restore.subscriptionItemId, restore.id);

          return await this.restoreResults.fail(restore, 'timeout', result ?? undefined);
        }

        if (!result) return;

        // The restart can come between two looks: then the run is gone, but its restart mark or result is there.
        if (result.restarting && (result.state !== 'running' || result.finishedCode !== null)) {
          await this.restores.transition(restore.id, 'running', {
            status: 'finishing',
            startedAt: new Date(),
            log: result.log,
          });

          return;
        }

        if (result.state === 'exited') {
          return result.exitCode === 0
            ? await this.restoreResults.finish(restore, result)
            : await this.restoreResults.fail(restore, backupErrorOfExit(result.exitCode, 'restore_failed'), result);
        }

        if (result.state === 'lost' || (result.state === 'unknown' && age > UNKNOWN_GRACE_MS)) {
          await this.hostTasks.recover(context.item, restore.id);

          return await this.restoreResults.fail(restore, 'interrupted', {
            ...result,
            warnings: [...new Set([...result.warnings, ...result.left])],
          });
        }

        await this.restores.transition(restore.id, 'running', { log: result.log });
      },
      this.logger,
    );
  }

  private async followSafetyBackup(restore: BackupRestoreEntity): Promise<void> {
    const safety = restore.safetyRunId ? await this.runs.findById(restore.safetyRunId) : null;

    if (safety && (safety.status === 'queued' || safety.status === 'running')) return;

    // Nothing of the selection exists on the server: nothing gets overwritten.
    const done =
      safety && (safety.status === 'succeeded' || safety.status === 'warning' || safety.error === 'nothing_to_back_up');

    if (done) {
      await this.restores.transition(restore.id, 'waiting', { status: 'queued' });
    } else {
      await this.restoreResults.fail(restore, 'safety_backup_failed');
    }
  }
}
