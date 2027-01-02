import { Injectable, Logger } from '@nestjs/common';

import { CHECK_INTERVAL_MS } from '../../constants/backup-worker.constants';
import type { BackupRestoreEntity } from '../../entities/backup-restore.entity';
import type { BackupRunEntity } from '../../entities/backup-run.entity';
import type { BackupSetEntity } from '../../entities/backup-set.entity';
import type { BackupTargetEntity } from '../../entities/backup-target.entity';
import { BackupRestoresRepository } from '../../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../../repositories/backup-targets.repository';
import type { BackupContents } from '../../types/backup-model.types';
import { errorMessage } from '../../utils/backup-errors.utils';
import { eachInParallel } from '../../utils/backup-parallel.utils';
import { restoreScriptInput } from '../../utils/backup-restore-input.utils';
import { buildTargetEnv } from '../../utils/backup-target.utils';
import { buildRestoreScript } from '../../utils/scripts/backup-restore-script.utils';
import { buildBackupRunScript } from '../../utils/scripts/backup-run-script.utils';
import { BackupAccessService } from '../backup-access.service';
import { BackupApplicationsService } from '../backup-applications.service';

import { BackupHostTasksService } from './backup-host-tasks.service';
import { BackupRestoreResultsService } from './backup-restore-results.service';
import { BackupRunResultsService } from './backup-run-results.service';
import { BackupStorageService } from './backup-storage.service';

/** Starts queued backups and restores on their servers. */
@Injectable()
export class BackupStartsService {
  private readonly logger = new Logger(BackupStartsService.name);

  constructor(
    private readonly targets: BackupTargetsRepository,
    private readonly sets: BackupSetsRepository,
    private readonly runs: BackupRunsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly access: BackupAccessService,
    private readonly storage: BackupStorageService,
    private readonly hostTasks: BackupHostTasksService,
    private readonly runResults: BackupRunResultsService,
    private readonly restoreResults: BackupRestoreResultsService,
    private readonly applications: BackupApplicationsService,
  ) {}

  /** Starts queued backups and restores, at most one task per server. */
  async startQueued(): Promise<void> {
    const queuedRestores = (await this.restores.listOpen()).filter((restore) => restore.status === 'queued');

    await eachInParallel(
      queuedRestores,
      async (restore) => {
        if (await this.sets.isItemBusy(restore.subscriptionItemId)) return;

        await this.startRestore(restore);
      },
      this.logger,
    );

    // Oldest first; a second one for the same server waits for the first.
    const started = new Set<string>();
    const queued = (await this.runs.listByStatus('queued')).filter((run) => {
      if (started.has(run.subscriptionItemId)) return false;

      started.add(run.subscriptionItemId);

      return true;
    });

    await eachInParallel(
      queued,
      async (run) => {
        if (await this.sets.isItemBusy(run.subscriptionItemId)) return;

        await this.startRun(run);
      },
      this.logger,
    );
  }

  private async startRun(run: BackupRunEntity): Promise<void> {
    if (!(await this.runs.transition(run.id, 'queued', { status: 'running', startedAt: new Date(), progress: 0 }))) {
      return;
    }

    run.status = 'running';
    run.startedAt = new Date();

    const context = await this.access.find(run.subscriptionId, run.subscriptionItemId);

    if (!context || context.item.suspendedAt) return await this.runResults.fail(run, 'server_unreachable');

    let set: BackupSetEntity;
    let target: BackupTargetEntity;

    try {
      const resolved = await this.storage.findSetFor(run);

      if (!resolved) return await this.runResults.fail(run, 'target_missing');

      ({ set, target } = resolved);
      run.setId = set.id;
      await this.runs.update(run.id, { setId: set.id });
    } catch (error) {
      this.logger.warn(`Preparing backup ${run.id} failed: ${errorMessage(error)}`);

      return await this.runResults.fail(run, 'backup_failed');
    }

    const contents = await this.resolveContents(run);
    const script = buildBackupRunScript({
      runId: run.id,
      ...contents,
      stopContainers: run.stopContainers,
      pauseSeconds: run.pauseSeconds ?? null,
      createSet: !set.initialized,
      check:
        target.type === 'ftp' ||
        target.type === 'ftps' ||
        Date.now() - (set.lastCheckAt ?? set.createdAt).getTime() > CHECK_INTERVAL_MS,
    });
    const error = await this.hostTasks.start(context.item, run.id, script, buildTargetEnv(target, set));

    if (error) await this.runResults.fail(run, error);
  }

  /** Applications become their Compose projects; the rest is used as stored. */
  private async resolveContents(run: BackupRunEntity): Promise<Omit<BackupContents, 'applications'>> {
    const { applications, ...contents } = run.contents;

    if (applications.length === 0) return contents;

    const installed = await this.applications.findApplications(run.subscriptionItemId);

    if (!installed) return contents;

    return {
      ...contents,
      projects: [
        ...new Set([
          ...contents.projects,
          ...installed.filter((app) => applications.includes(app.installationId)).map((app) => app.project),
        ]),
      ],
    };
  }

  private async startRestore(restore: BackupRestoreEntity): Promise<void> {
    const started = { status: 'running' as const, startedAt: new Date() };

    if (!(await this.restores.transition(restore.id, 'queued', started))) return;

    Object.assign(restore, started);

    const run = await this.runs.findById(restore.runId);
    const set = run?.setId ? await this.sets.findById(run.setId) : null;
    const target = set ? await this.targets.findById(set.targetId) : null;
    const context = await this.access.find(restore.subscriptionId, restore.subscriptionItemId);

    // Checked again right before the credentials leave: source, storage and destination belong to one customer.
    if (!run || !set || !target || [run.userId, set.userId, target.userId].some((id) => id !== restore.userId)) {
      return await this.restoreResults.fail(restore, 'set_missing');
    }

    if (!context || context.ownerUserId !== restore.userId || context.item.suspendedAt) {
      return await this.restoreResults.fail(restore, 'server_unreachable');
    }

    const script = buildRestoreScript(restoreScriptInput(restore, run));
    const error = await this.hostTasks.start(context.item, restore.id, script, buildTargetEnv(target, set));

    if (error) await this.restoreResults.fail(restore, error);
  }
}
