import { CONTAINER_MANAGER_API, type ContainerManagerApi } from '@decabill/container-manager-api';
import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';

import {
  BACKUP_DEFAULT_PLAN_NAME,
  BACKUP_MAX_PLANS_PER_SERVICE,
  BACKUP_PAUSE_DEFAULT_SECONDS,
  DEFAULT_BACKUP_RETENTION,
} from '../constants/backup-limits.constants';
import { BACKUP_SETTINGS } from '../constants/backup-manager.settings';
import type {
  BackupContentOptionsDto,
  BackupPlanDto,
  BackupPlanInputDto,
  BackupServiceOverviewDto,
  BackupServiceRowDto,
} from '../dto/backup-manager.dto';
import type { BackupPlanEntity } from '../entities/backup-plan.entity';
import type { BackupTargetEntity } from '../entities/backup-target.entity';
import { BackupPlansRepository } from '../repositories/backup-plans.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import { BackupSetsRepository } from '../repositories/backup-sets.repository';
import { BackupTargetsRepository } from '../repositories/backup-targets.repository';
import type { BackupActor, BackupServiceContext } from '../types/backup-access.types';
import type { BackupSchedule } from '../types/backup-model.types';
import { backupServiceName } from '../utils/backup-access.utils';
import { backupConflict } from '../utils/backup-errors.utils';
import {
  normalizeContainerHandling,
  normalizeContents,
  normalizeSchedule,
  planState,
} from '../utils/backup-plan.utils';
import { nextBackupRun, staggeredNightTime } from '../utils/backup-schedule.utils';

import { BackupAccessService } from './backup-access.service';
import { BackupApplicationsService } from './backup-applications.service';
import { BackupEventsService } from './backup-events.service';
import { BackupSetupService } from './backup-setup.service';
import { BackupQueueService } from './worker/backup-queue.service';
import { BackupRunnerService } from './worker/backup-runner.service';
import { BackupStorageService } from './worker/backup-storage.service';

type BackupPlanSettings = Pick<
  BackupPlanEntity,
  | 'name'
  | 'enabled'
  | 'targetId'
  | 'mode'
  | 'fullInterval'
  | 'schedule'
  | 'contents'
  | 'retention'
  | 'stopContainers'
  | 'pauseContainers'
  | 'maxPauseSeconds'
>;

/** Backup plans of services: what, when, where to, how long. */
@Injectable()
export class BackupPlansService {
  constructor(
    private readonly plans: BackupPlansRepository,
    private readonly targets: BackupTargetsRepository,
    private readonly runs: BackupRunsRepository,
    private readonly sets: BackupSetsRepository,
    private readonly access: BackupAccessService,
    private readonly setup: BackupSetupService,
    private readonly storage: BackupStorageService,
    private readonly queue: BackupQueueService,
    private readonly runner: BackupRunnerService,
    private readonly applications: BackupApplicationsService,
    private readonly events: BackupEventsService,
    @Optional() @Inject(CONTAINER_MANAGER_API) private readonly containers?: ContainerManagerApi,
  ) {}

  /** The "Backups" tab of a service. */
  async overview(subscriptionId: string, itemId: string, actor: BackupActor): Promise<BackupServiceOverviewDto> {
    const context = await this.access.assertService(subscriptionId, itemId, actor);
    const [plans, targets, toolsStatus] = await Promise.all([
      this.plans.listByItem(itemId),
      this.targets.listByUser(context.ownerUserId),
      this.setup.probe(context.item),
    ]);

    return {
      userId: context.ownerUserId,
      subscriptionId,
      subscriptionItemId: itemId,
      serviceName: context.serviceName,
      hasTarget: targets.length > 0,
      toolsStatus,
      containerManager: context.modules.containerManager,
      applicationStore: context.modules.applicationStore,
      suspended: !!context.item.suspendedAt,
      plans: await this.toDtos(plans, targets),
    };
  }

  /** Compose projects, volumes and applications of the server (null: not available right now). */
  async contentOptions(subscriptionId: string, itemId: string, actor: BackupActor): Promise<BackupContentOptionsDto> {
    const { modules } = await this.access.assertService(subscriptionId, itemId, actor);
    const [inventory, applications] = await Promise.all([
      modules.containerManager && this.containers
        ? this.containers.hosts.getInventory(subscriptionId, itemId).catch(() => null)
        : null,
      modules.applicationStore ? this.applications.findApplications(itemId) : null,
    ]);

    return {
      projects: inventory?.projects ?? null,
      volumes: inventory?.volumes ?? null,
      applications:
        applications?.map(({ installationId, name, project }) => ({ id: installationId, name, project })) ?? null,
    };
  }

  /** Services with backups (filters and restore destinations). */
  async listServices(actor: BackupActor, userId?: string): Promise<BackupServiceRowDto[]> {
    return (await this.access.listServicesOf(this.access.ownerOf(actor, userId))).map((item) => ({
      subscriptionId: item.subscriptionId,
      subscriptionItemId: item.id,
      serviceName: backupServiceName(item, item.subscription),
    }));
  }

  async create(
    subscriptionId: string,
    itemId: string,
    dto: BackupPlanInputDto,
    actor: BackupActor,
  ): Promise<BackupPlanDto> {
    const context = await this.access.assertService(subscriptionId, itemId, actor, { change: true });

    if ((await this.plans.listByItem(itemId)).length >= BACKUP_MAX_PLANS_PER_SERVICE) {
      throw backupConflict('too_many_plans', `At most ${BACKUP_MAX_PLANS_PER_SERVICE} plans per service are allowed`);
    }

    const data = await this.normalize(dto, context, null);
    const plan = await this.plans.create({
      ...data,
      userId: context.ownerUserId,
      subscriptionId,
      subscriptionItemId: itemId,
      nextRunAt: data.enabled ? nextBackupRun(data.schedule, new Date()) : null,
      activeSince: new Date(),
    });

    await this.audit(plan, actor, 'create');

    return await this.toDto(plan);
  }

  async update(
    subscriptionId: string,
    itemId: string,
    planId: string,
    dto: BackupPlanInputDto,
    actor: BackupActor,
  ): Promise<BackupPlanDto> {
    const context = await this.access.assertService(subscriptionId, itemId, actor, { change: true });
    const plan = await this.getOwned(itemId, planId);
    const data = await this.normalize(dto, context, plan);
    const rescheduled =
      JSON.stringify(data.schedule) !== JSON.stringify(plan.schedule) || data.enabled !== plan.enabled;

    Object.assign(plan, data);

    if (rescheduled || !data.enabled) {
      plan.nextRunAt = data.enabled ? nextBackupRun(data.schedule, new Date()) : null;
      plan.activeSince = new Date();
      plan.overdueNotifiedAt = null;
    }

    const saved = await this.plans.save(plan);

    await this.audit(saved, actor, 'update');

    return await this.toDto(saved);
  }

  /** Removes the plan; its backups stay listed until they are deleted by hand. */
  async remove(subscriptionId: string, itemId: string, planId: string, actor: BackupActor): Promise<void> {
    await this.access.assertService(subscriptionId, itemId, actor, { change: true });

    const plan = await this.getOwned(itemId, planId);

    if (await this.runs.findOpenByPlan(plan.id)) {
      throw backupConflict('backup_running', 'A backup of this plan is running. Cancel it first.');
    }

    await this.end(plan);
    await this.audit(plan, actor, 'delete');
  }

  /** The plan goes, its sets take no new backups. */
  async end(plan: BackupPlanEntity): Promise<void> {
    await this.sets.retireByPlan(plan.id);
    await this.plans.delete(plan.id);
  }

  /** Queues a backup now; returns its id. */
  async runNow(subscriptionId: string, itemId: string, planId: string, actor: BackupActor): Promise<{ id: string }> {
    const context = await this.access.assertService(subscriptionId, itemId, actor, { change: true });
    const plan = await this.getOwned(itemId, planId);

    if (await this.runs.findOpenByPlan(plan.id)) {
      throw backupConflict('backup_running', 'A backup of this plan is already running');
    }

    if (!(await this.storage.findTargetOf(plan))) {
      throw backupConflict('target_missing', 'Add a backup target first');
    }

    const run = await this.queue.add(plan, context.serviceName, 'manual', actor.actorUserId ?? null);

    await this.events.record(context.ownerUserId, actor, {
      resourceType: 'backup',
      action: 'start',
      resourceId: run.id,
      subscriptionId,
      itemId,
    });
    this.runner.startSoon();

    return { id: run.id };
  }

  /** Installs the tools again (after a failed setup). */
  async retrySetup(subscriptionId: string, itemId: string, actor: BackupActor): Promise<void> {
    const context = await this.access.assertService(subscriptionId, itemId, actor, { change: true });

    void this.setup.install(context.item);
  }

  /** The plan every service starts with: the entire server, every night, to the default target. */
  async createDefaultPlan(context: BackupServiceContext): Promise<void> {
    if ((await this.plans.listByItem(context.item.id)).length > 0) return;

    const schedule: BackupSchedule = {
      frequency: 'daily',
      time: staggeredNightTime(context.item.id),
      timezone: BACKUP_SETTINGS.values.timezone,
    };

    await this.plans.create({
      userId: context.ownerUserId,
      subscriptionId: context.subscription.id,
      subscriptionItemId: context.item.id,
      name: BACKUP_DEFAULT_PLAN_NAME,
      enabled: true,
      targetId: null,
      mode: 'incremental',
      fullInterval: 'never',
      schedule,
      contents: { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] },
      retention: DEFAULT_BACKUP_RETENTION,
      stopContainers: false,
      pauseContainers: false,
      maxPauseSeconds: BACKUP_PAUSE_DEFAULT_SECONDS,
      nextRunAt: nextBackupRun(schedule, new Date()),
      activeSince: new Date(),
    });

    if (!(await this.targets.findDefault(context.ownerUserId))) {
      this.events.targetMissing(context.ownerUserId, {
        subscriptionId: context.subscription.id,
        itemId: context.item.id,
        serviceName: context.serviceName,
      });
    }
  }

  async toDtos(plans: BackupPlanEntity[], targets: BackupTargetEntity[]): Promise<BackupPlanDto[]> {
    const ids = plans.map((plan) => plan.id);
    const [latest, usable, open] = await Promise.all([
      this.runs.listLatestByPlans(ids, false),
      this.runs.listLatestByPlans(ids, true),
      Promise.all(plans.map((plan) => this.runs.findOpenByPlan(plan.id))),
    ]);

    return plans.map((plan, index) => {
      const target = targets.find((row) => (plan.targetId ? row.id === plan.targetId : row.isDefault)) ?? null;
      const last = latest.get(plan.id) ?? null;
      const success = usable.get(plan.id) ?? null;

      return {
        id: plan.id,
        subscriptionId: plan.subscriptionId,
        subscriptionItemId: plan.subscriptionItemId,
        name: plan.name,
        enabled: plan.enabled,
        targetId: plan.targetId,
        effectiveTargetId: target?.id ?? null,
        effectiveTargetName: target?.name ?? null,
        mode: plan.mode,
        fullInterval: plan.fullInterval,
        schedule: plan.schedule,
        contents: plan.contents,
        retention: plan.retention,
        stopContainers: plan.stopContainers,
        pauseContainers: plan.pauseContainers,
        maxPauseSeconds: plan.maxPauseSeconds,
        state: planState(plan, target, open[index], last, success, new Date()),
        nextRunAt: plan.enabled && target ? (plan.nextRunAt?.toISOString() ?? null) : null,
        lastRunAt: (last?.finishedAt ?? last?.queuedAt)?.toISOString() ?? null,
        lastSuccessAt: success?.finishedAt?.toISOString() ?? null,
        lastError: last?.status === 'failed' ? last.error : null,
      };
    });
  }

  private async toDto(plan: BackupPlanEntity): Promise<BackupPlanDto> {
    return (await this.toDtos([plan], await this.targets.listByUser(plan.userId)))[0];
  }

  private async getOwned(itemId: string, planId: string): Promise<BackupPlanEntity> {
    const plan = await this.plans.findById(planId);

    if (!plan || plan.subscriptionItemId !== itemId) throw new NotFoundException('Backup plan not found');

    return plan;
  }

  private async normalize(
    dto: BackupPlanInputDto,
    context: BackupServiceContext,
    stored: BackupPlanEntity | null,
  ): Promise<BackupPlanSettings> {
    const targetId = dto.targetId ?? null;

    if (targetId && (await this.targets.findById(targetId))?.userId !== context.ownerUserId) {
      throw new BadRequestException('Backup target not found');
    }

    return {
      name: dto.name.trim(),
      enabled: dto.enabled,
      targetId,
      mode: dto.mode,
      fullInterval: dto.mode === 'incremental' ? dto.fullInterval : 'never',
      schedule: normalizeSchedule(dto.schedule),
      contents: normalizeContents(dto.contents, context.modules, stored?.contents ?? null),
      retention: { ...dto.retention },
      ...normalizeContainerHandling(dto, stored),
    };
  }

  private async audit(plan: BackupPlanEntity, actor: BackupActor, action: string): Promise<void> {
    await this.events.record(plan.userId, actor, {
      resourceType: 'plan',
      action,
      resourceId: plan.id,
      subscriptionId: plan.subscriptionId,
      itemId: plan.subscriptionItemId,
      context: { name: plan.name, enabled: plan.enabled },
    });
  }
}
