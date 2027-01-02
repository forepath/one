import { Injectable, Logger } from '@nestjs/common';

import { BACKUP_SETTINGS } from '../../constants/backup-manager.settings';
import { HOUR_MS, UNKNOWN_GRACE_MS } from '../../constants/backup-worker.constants';
import { BackupRunsRepository } from '../../repositories/backup-runs.repository';
import { eachInParallel } from '../../utils/backup-parallel.utils';
import { BackupAccessService } from '../backup-access.service';

import { BackupHostTasksService } from './backup-host-tasks.service';
import { BackupRunResultsService } from './backup-run-results.service';

/** Looks after running backups until they end. */
@Injectable()
export class BackupRunFollowerService {
  private readonly logger = new Logger(BackupRunFollowerService.name);

  constructor(
    private readonly runs: BackupRunsRepository,
    private readonly access: BackupAccessService,
    private readonly hostTasks: BackupHostTasksService,
    private readonly runResults: BackupRunResultsService,
  ) {}

  async followAll(now: Date): Promise<void> {
    await eachInParallel(
      await this.runs.listByStatus('running'),
      async (run) => {
        const context = await this.access.find(run.subscriptionId, run.subscriptionItemId);
        const age = now.getTime() - (run.startedAt ?? run.queuedAt).getTime();

        if (!context) return await this.runResults.fail(run, 'interrupted');

        if (age > BACKUP_SETTINGS.values.maxHours * HOUR_MS) {
          await this.hostTasks.stop(run.subscriptionId, run.subscriptionItemId, run.id);

          return await this.runResults.fail(run, 'timeout');
        }

        const result = await this.hostTasks.readResult(context.item, run.id);

        if (!result) return;

        if (result.state === 'exited') return await this.runResults.finish(run, result);

        if (result.state === 'lost' || (result.state === 'unknown' && age > UNKNOWN_GRACE_MS)) {
          await this.hostTasks.recover(context.item, run.id);

          return await this.runResults.fail(run, 'interrupted', result);
        }

        if (result.state === 'running') {
          await this.runs.transition(run.id, 'running', { progress: result.progress ?? run.progress, log: result.log });
        }
      },
      this.logger,
    );
  }
}
