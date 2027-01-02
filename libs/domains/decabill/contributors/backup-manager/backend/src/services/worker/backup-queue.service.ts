import { Injectable } from '@nestjs/common';

import type { BackupPlanEntity } from '../../entities/backup-plan.entity';
import type { BackupRestoreEntity } from '../../entities/backup-restore.entity';
import type { BackupRunEntity } from '../../entities/backup-run.entity';
import { BackupPlansRepository } from '../../repositories/backup-plans.repository';
import { BackupRestoresRepository } from '../../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../../repositories/backup-runs.repository';
import type { BackupRunTrigger } from '../../types/backup-model.types';
import { nextBackupRun } from '../../utils/backup-schedule.utils';
import { BackupAccessService } from '../backup-access.service';

import { BackupHostTasksService } from './backup-host-tasks.service';
import { BackupStorageService } from './backup-storage.service';

/** Queues backups and takes them back. */
@Injectable()
export class BackupQueueService {
  constructor(
    private readonly plans: BackupPlansRepository,
    private readonly runs: BackupRunsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly access: BackupAccessService,
    private readonly storage: BackupStorageService,
    private readonly hostTasks: BackupHostTasksService,
  ) {}

  async add(
    plan: BackupPlanEntity,
    serviceName: string,
    trigger: BackupRunTrigger,
    actorUserId: string | null,
  ): Promise<BackupRunEntity> {
    return await this.runs.create({
      userId: plan.userId,
      subscriptionId: plan.subscriptionId,
      subscriptionItemId: plan.subscriptionItemId,
      serviceName,
      planId: plan.id,
      planName: plan.name,
      kind: 'backup',
      trigger,
      mode: plan.mode,
      status: 'queued',
      contents: plan.contents,
      stopContainers: plan.stopContainers,
      pauseSeconds: plan.pauseContainers ? plan.maxPauseSeconds : null,
      actorUserId,
      queuedAt: new Date(),
    });
  }

  /** Missed starts (worker down, server suspended) run once, then the plan continues with its next regular start. */
  async addDue(now: Date): Promise<void> {
    for (const plan of await this.plans.listDue(now)) {
      if (!(await this.plans.advance(plan, nextBackupRun(plan.schedule, now)))) continue;

      const context = await this.access.find(plan.subscriptionId, plan.subscriptionItemId);

      if (!context || context.item.suspendedAt || !(await this.storage.findTargetOf(plan))) continue;

      if (await this.runs.findOpenByPlan(plan.id)) continue;

      await this.add(plan, context.serviceName, 'schedule', null);
    }
  }

  /** Stops a queued or running backup. */
  async cancelRun(run: BackupRunEntity): Promise<boolean> {
    const finished = { status: 'canceled' as const, finishedAt: new Date(), progress: null };

    if (await this.runs.transition(run.id, 'queued', finished)) return true;

    if (!(await this.runs.transition(run.id, 'running', finished))) return false;

    await this.hostTasks.stop(run.subscriptionId, run.subscriptionItemId, run.id);

    return true;
  }

  async cancelRestore(restore: BackupRestoreEntity): Promise<boolean> {
    const finished = { status: 'canceled' as const, finishedAt: new Date() };

    for (const status of ['waiting', 'queued'] as const) {
      if (await this.restores.transition(restore.id, status, finished)) {
        const safety = restore.safetyRunId ? await this.runs.findById(restore.safetyRunId) : null;

        if (safety) await this.cancelRun(safety);

        return true;
      }
    }

    return false;
  }
}
