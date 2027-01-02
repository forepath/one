import { NOTICES, type NoticesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { BackupRunEntity } from '../../entities/backup-run.entity';
import type { BackupSetEntity } from '../../entities/backup-set.entity';
import { BackupPlansRepository } from '../../repositories/backup-plans.repository';
import { BackupRunsRepository } from '../../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../../repositories/backup-targets.repository';
import type { BackupErrorCode } from '../../types/backup-model.types';
import type { BackupHostResult } from '../../types/backup-results.types';
import { backupErrorOfExit } from '../../utils/backup-exit-codes.utils';
import { toStoredCount } from '../../utils/backup-parse-values.utils';
import { selectExpiredBackups } from '../../utils/backup-retention.utils';
import { BackupEventsService } from '../backup-events.service';

/** What follows when a backup ends: its result, its set, its target and older backups. */
@Injectable()
export class BackupRunResultsService {
  constructor(
    private readonly plans: BackupPlansRepository,
    private readonly targets: BackupTargetsRepository,
    private readonly sets: BackupSetsRepository,
    private readonly runs: BackupRunsRepository,
    private readonly events: BackupEventsService,
    @Inject(NOTICES) private readonly notices: NoticesApi,
  ) {}

  async finish(run: BackupRunEntity, result: BackupHostResult): Promise<void> {
    const set = run.setId ? await this.sets.findById(run.setId) : null;

    if (set) await this.noteAccess(set, result);

    if (result.exitCode !== 0 || !result.snapshots.some((snapshot) => snapshot.kind === 'files')) {
      const error = backupErrorOfExit(result.exitCode, 'backup_failed');

      // The set is gone or broken: the next backup starts a new one instead of failing forever.
      if (set && ['set_missing', 'wrong_password', 'check_failed'].includes(error)) {
        await this.sets.update(set.id, { retired: true });
      }

      return await this.fail(run, error, result);
    }

    const data: Partial<BackupRunEntity> = {
      status: result.warnings.length > 0 ? 'warning' : 'succeeded',
      finishedAt: new Date(),
      progress: null,
      error: null,
      log: result.log,
      warnings: result.warnings,
      snapshots: result.snapshots,
      manifest: result.manifest,
      filesTotal: toStoredCount(result.filesTotal),
      bytesTotal: toStoredCount(result.bytesTotal),
      bytesAdded: toStoredCount(result.bytesAdded),
    };

    if (!(await this.runs.transition(run.id, 'running', data))) return;

    Object.assign(run, data);

    const target = set ? await this.targets.findById(set.targetId) : null;

    if (target) {
      await this.targets.update(target.id, { status: 'verified', lastVerifiedAt: new Date(), lastError: null });
    }

    if (run.planId && set) await this.updatePlan(run, set);

    await this.events.runFinished(run, target?.name ?? null);
    this.notices.signalStateChange();
  }

  async fail(run: BackupRunEntity, error: BackupErrorCode, result?: BackupHostResult): Promise<void> {
    const data: Partial<BackupRunEntity> = {
      status: 'failed',
      error,
      finishedAt: new Date(),
      progress: null,
      ...(result ? { log: result.log, warnings: result.warnings } : {}),
    };

    if (!(await this.runs.transition(run.id, 'running', data))) return;

    Object.assign(run, data);

    const set = run.setId ? await this.sets.findById(run.setId) : null;
    const target = set ? await this.targets.findById(set.targetId) : null;

    if (target && (error.startsWith('target_') || error === 'no_space')) {
      await this.targets.update(target.id, { status: 'failed', lastError: error });
    }

    // A failed full backup leaves nothing usable: its set is removed.
    if (set && run.mode === 'full' && run.planId) await this.sets.update(set.id, { retired: true });

    await this.events.runFinished(run, target?.name ?? null);
    this.notices.signalStateChange();
  }

  /** Remembers what the access to the target showed: first use of the set, its check, the SFTP host key. */
  private async noteAccess(set: BackupSetEntity, result: BackupHostResult): Promise<void> {
    if (result.initialized || result.checked) {
      await this.sets.update(set.id, {
        ...(result.initialized ? { initialized: true } : {}),
        ...(result.checked ? { lastCheckAt: new Date() } : {}),
      });
    }

    // The run names the server it used: the target may point to another one by now.
    if (result.hostKeys.length > 0 && result.hostKeyServer) {
      await this.targets.pinHostKeys(set.targetId, result.hostKeyServer, result.hostKeys);
    }
  }

  private async updatePlan(run: BackupRunEntity, set: BackupSetEntity): Promise<void> {
    const plan = run.planId ? await this.plans.findById(run.planId) : null;

    if (!plan) return;

    if (run.mode === 'full') {
      await this.sets.update(set.id, { retired: true });
    }

    await this.sets.retireOthers(plan.id, set.targetId, set.id);
    await this.plans.update(plan.id, { overdueNotifiedAt: null });

    // Retention counts per plan and target: backups on a former target stay until they are deleted by hand.
    const setIds = (await this.sets.listByItem(run.subscriptionItemId))
      .filter((entry) => entry.planId === plan.id && entry.targetId === set.targetId)
      .map((entry) => entry.id);
    const usable = await this.runs.listUsableBySets(setIds);

    await this.runs.markDeleting(
      selectExpiredBackups(
        usable.map((entry) => ({ id: entry.id, finishedAt: entry.finishedAt ?? entry.queuedAt })),
        plan.retention,
        plan.schedule.timezone,
      ),
    );
  }
}
