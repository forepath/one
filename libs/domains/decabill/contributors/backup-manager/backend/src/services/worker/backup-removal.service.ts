import { randomUUID } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';

import { BACKUP_SETTINGS } from '../../constants/backup-manager.settings';
import { BACKUP_OPEN_RESTORE_STATUSES } from '../../constants/backup-model.constants';
import { CLEANUP_RETRY_MS, DAY_MS, HOUR_MS, UNKNOWN_GRACE_MS } from '../../constants/backup-worker.constants';
import type { BackupRunEntity } from '../../entities/backup-run.entity';
import type { BackupSetEntity } from '../../entities/backup-set.entity';
import { BackupRestoresRepository } from '../../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../../repositories/backup-targets.repository';
import { eachInParallel } from '../../utils/backup-parallel.utils';
import { buildTargetEnv, targetLocation } from '../../utils/backup-target.utils';
import { buildBackupCleanupScript } from '../../utils/scripts/backup-cleanup-script.utils';
import { BackupAccessService } from '../backup-access.service';

import { BackupHostTasksService } from './backup-host-tasks.service';
import { BackupStorageService } from './backup-storage.service';

/** Removes expired and deleted backups. */
@Injectable()
export class BackupRemovalService {
  private readonly logger = new Logger(BackupRemovalService.name);

  constructor(
    private readonly targets: BackupTargetsRepository,
    private readonly sets: BackupSetsRepository,
    private readonly runs: BackupRunsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly access: BackupAccessService,
    private readonly storage: BackupStorageService,
    private readonly hostTasks: BackupHostTasksService,
  ) {}

  /** Removes expired and deleted backups from the targets, through a server of the customer. */
  async removeExpired(now: Date): Promise<void> {
    await this.runs.markExpiredSafety(new Date(now.getTime() - BACKUP_SETTINGS.values.safetyDays * DAY_MS));

    await eachInParallel(await this.sets.listCleaning(), (set) => this.followRemoval(set, now), this.logger);

    const claimed = new Set<string>();

    for (const set of await this.sets.listCleanupCandidates(new Date(now.getTime() - CLEANUP_RETRY_MS))) {
      if (await this.isReadByRestore(set.id)) continue;

      const deleting = await this.runs.listDeletingBySet(set.id);
      const remaining = await this.runs.listUsableBySets([set.id]);

      // Nothing ever reached the target.
      if (!set.initialized && remaining.length === 0) {
        await this.dropSet(set, deleting);
        continue;
      }

      const target = await this.targets.findById(set.targetId);
      const via = target ? await this.storage.findServerFor(set) : null;

      if (!target || !via || claimed.has(via.item.id) || (await this.sets.isItemBusy(via.item.id))) continue;

      claimed.add(via.item.id);

      const cleanupId = randomUUID();

      if (!(await this.sets.claimCleanup(set.id, cleanupId, via.item.id))) continue;

      const purge = remaining.length === 0;
      const script = buildBackupCleanupScript({
        runId: cleanupId,
        snapshotIds: deleting.flatMap((run) => run.snapshots.map((snapshot) => snapshot.id)),
        purgeLocation: purge ? targetLocation(target, set.path) : null,
      });

      if (await this.hostTasks.start(via.item, cleanupId, script, buildTargetEnv(target, set))) {
        await this.sets.update(set.id, { cleanupRunId: null, cleanupItemId: null });
      }
    }
  }

  async pruneHistory(now: Date): Promise<void> {
    await this.runs.pruneHistory(new Date(now.getTime() - BACKUP_SETTINGS.values.historyDays * DAY_MS));
  }

  private async followRemoval(set: BackupSetEntity, now: Date): Promise<void> {
    if (!set.cleanupRunId || !set.cleanupItemId) return;

    const release = (): Promise<void> => this.sets.update(set.id, { cleanupRunId: null, cleanupItemId: null });
    const context = await this.access.assertOwnItem(set.cleanupItemId, set.userId).catch(() => null);
    const age = now.getTime() - (set.cleanupAt?.getTime() ?? 0);

    if (!context) return await release();

    const result = await this.hostTasks.readResult(context.item, set.cleanupRunId);

    if (!result) {
      if (age > BACKUP_SETTINGS.values.maxHours * HOUR_MS) await release();

      return;
    }

    if (result.state === 'running' && age <= BACKUP_SETTINGS.values.maxHours * HOUR_MS) return;

    if (result.state === 'unknown' && age < UNKNOWN_GRACE_MS) return;

    if (result.state === 'exited' && result.exitCode === 0) {
      // Only what was marked before the removal started: a backup deleted meanwhile waits for the next one.
      const removed = (await this.runs.listDeletingBySet(set.id)).filter(
        (run) => run.deletingSince !== null && set.cleanupAt !== null && run.deletingSince <= set.cleanupAt,
      );

      if ((await this.runs.listUsableBySets([set.id])).length === 0 && set.retired) {
        await this.dropSet(set, removed);
      } else {
        await this.runs.deleteByIds(removed.map((run) => run.id));
        await this.sets.update(set.id, { cleanupRunId: null, cleanupItemId: null, cleanupAt: null });
      }

      return;
    }

    if (result.state === 'running')
      await this.hostTasks.stop(context.subscription.id, context.item.id, set.cleanupRunId);

    this.logger.warn(`Removing backups of set ${set.id} failed: exit ${result.exitCode ?? result.state}`);
    await release();
  }

  private async dropSet(set: BackupSetEntity, deleting: BackupRunEntity[]): Promise<void> {
    await this.runs.deleteByIds(deleting.map((run) => run.id));
    await this.runs.detachUnusable(set.id);
    await this.sets.delete(set.id);
  }

  private async isReadByRestore(setId: string): Promise<boolean> {
    for (const restore of await this.restores.listOpen()) {
      if ((BACKUP_OPEN_RESTORE_STATUSES as readonly string[]).includes(restore.status)) {
        const run = await this.runs.findById(restore.runId);

        if (run?.setId === setId) return true;
      }
    }

    return false;
  }
}
