import { Injectable, Logger } from '@nestjs/common';

import type { MetricChart, MetricQuery } from '../../../metrics/service-metrics.types';
import { AddonsRepository } from '../../../repositories/addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import type { AddonGuardContext, AddonGuardResult } from '../../../services/addon-module-registry.service';
import { BACKUP_CONFIG_UNINSTALL } from '../constants/backup-manager.constants';
import { BackupPlansRepository } from '../repositories/backup-plans.repository';
import { BackupRestoresRepository } from '../repositories/backup-restores.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import { BackupTargetsRepository } from '../repositories/backup-targets.repository';

import { BackupAccessService, backupServiceName } from './backup-access.service';
import { BackupPlansService } from './backup-plans.service';
import { BackupRunnerService } from './backup-runner.service';
import { BackupSetupService } from './backup-setup.service';

interface ServiceRef {
  subscriptionId: string;
  subscriptionItemId?: string;
  addonId: string;
}

/** Start and end of the add-on on a service, its overview values and its charts. */
@Injectable()
export class BackupLifecycleService {
  private readonly logger = new Logger(BackupLifecycleService.name);

  constructor(
    private readonly subscriptions: SubscriptionsRepository,
    private readonly items: SubscriptionItemsRepository,
    private readonly addons: AddonsRepository,
    private readonly planRows: BackupPlansRepository,
    private readonly runs: BackupRunsRepository,
    private readonly restores: BackupRestoresRepository,
    private readonly targets: BackupTargetsRepository,
    private readonly access: BackupAccessService,
    private readonly plans: BackupPlansService,
    private readonly runner: BackupRunnerService,
    private readonly setup: BackupSetupService,
  ) {}

  /** Nightly backups start on their own; the tools are installed in the background. */
  async provision(ctx: ServiceRef): Promise<void> {
    const subscription = await this.subscriptions.findById(ctx.subscriptionId);
    const item = ctx.subscriptionItemId
      ? await this.items.findByIdAndSubscriptionId(ctx.subscriptionItemId, ctx.subscriptionId)
      : null;

    if (!subscription || !item) throw new Error('Backups need the service, which is not available yet');

    await this.plans.createDefaultPlan({
      subscription,
      item,
      ownerUserId: subscription.userId,
      serviceName: backupServiceName(item, subscription),
      modules: { containerManager: false, applicationStore: false },
    });
    void this.setup.install(item);
  }

  /** A running restore changes the server: the add-on stays until it is done. */
  async canDeactivate(ctx: AddonGuardContext): Promise<AddonGuardResult> {
    if (
      !ctx.subscriptionItemId ||
      (await this.restores.countOpen({ subscriptionItemId: ctx.subscriptionItemId })) === 0
    ) {
      return { allowed: true };
    }

    return { allowed: false, code: 'backup_restore_running', message: 'A restore is running on this service' };
  }

  /**
   * Plans end with the add-on, made backups stay listed and restorable. The tools stay on the server unless the catalog
   * add-on says otherwise (read live: the order-time copy could have been filled by a customer).
   */
  async teardown(ctx: ServiceRef & { teardownReason?: string }): Promise<void> {
    const itemId = ctx.subscriptionItemId;

    if (!itemId) return;

    for (const status of ['queued', 'running'] as const) {
      for (const run of await this.runs.findByStatus(status)) {
        if (run.subscriptionItemId === itemId) await this.runner.cancelRun(run);
      }
    }

    for (const plan of await this.planRows.findByItem(itemId)) await this.plans.end(plan);

    if (ctx.teardownReason === 'subscription-teardown') return;

    const defaults = await this.addons
      .findById(ctx.addonId)
      .then((addon) => addon?.configDefaultValues)
      .catch(() => null);
    const item = await this.items.findByIdAndSubscriptionId(itemId, ctx.subscriptionId);

    if (item && isTruthy(defaults?.[BACKUP_CONFIG_UNINSTALL])) {
      void this.setup
        .uninstall(item)
        .catch((error: unknown) => this.logger.warn(`Removing the backup tools failed: ${String(error)}`));
    }
  }

  async summary(itemId: string): Promise<Record<string, unknown>> {
    const plans = await this.planRows.findByItem(itemId);
    const userId = plans[0]?.userId;
    const dtos = plans.length > 0 ? await this.plans.toDtos(plans, await this.targets.findByUser(userId)) : [];
    const newest = (values: Array<string | null>) => values.filter((value) => value !== null).sort();

    return {
      planCount: plans.length,
      waitingForTarget: dtos.some((plan) => plan.state === 'waiting_target'),
      failing: dtos.filter((plan) => plan.state === 'failed' || plan.state === 'overdue').length,
      lastSuccessAt: newest(dtos.map((plan) => plan.lastSuccessAt)).at(-1) ?? null,
      nextRunAt: newest(dtos.map((plan) => plan.nextRunAt))[0] ?? null,
    };
  }

  /** Size and duration of the finished backups, one line per plan. */
  async metrics(itemId: string, query: MetricQuery): Promise<MetricChart[]> {
    const runs = (await this.runs.findUsableByItemSince(itemId, query.from)).filter(
      (run) => run.finishedAt !== null && run.finishedAt <= query.to,
    );
    const plans = new Map(runs.map((run) => [run.planId ?? run.planName ?? '', run.planName ?? '']));
    const series = (value: (run: (typeof runs)[number]) => number | null) =>
      [...plans].slice(0, 10).map(([key, label], index) => ({
        key: `plan_${index}`,
        label: label || 'Backup',
        points: runs
          .filter((run) => (run.planId ?? run.planName ?? '') === key)
          .flatMap((run): Array<[number, number]> => {
            const point = value(run);

            return point === null || !run.finishedAt ? [] : [[run.finishedAt.getTime(), point]];
          }),
      }));

    return [
      {
        key: 'backup_size',
        title: 'Backup size',
        unit: 'bytes',
        series: series((run) => (run.bytesTotal === null ? null : Number(run.bytesTotal))),
      },
      {
        key: 'backup_added',
        title: 'New data per backup',
        unit: 'bytes',
        series: series((run) => (run.bytesAdded === null ? null : Number(run.bytesAdded))),
      },
      {
        key: 'backup_duration',
        title: 'Backup duration',
        unit: 'seconds',
        series: series((run) =>
          run.startedAt && run.finishedAt
            ? Math.max(0, Math.round((run.finishedAt.getTime() - run.startedAt.getTime()) / 1000))
            : null,
        ),
      },
    ];
  }

  async tick(): Promise<void> {
    await this.runner.tick();
  }
}

export function isTruthy(value: unknown): boolean {
  return value === true || (typeof value === 'string' && ['true', '1', 'yes'].includes(value.trim().toLowerCase()));
}
