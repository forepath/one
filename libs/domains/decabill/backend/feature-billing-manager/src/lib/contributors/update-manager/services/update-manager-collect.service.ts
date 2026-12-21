import { Injectable, Logger } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { NodeExecutionService } from '../../../services/node-execution.service';
import type { ContributorJobContext } from '../../../utils/contributor-job.types';
import { UPDATE_MANAGER_MODULE_KEY } from '../constants/update-manager.constants';
import { updateManagerCheckConcurrency, updateManagerRunRetentionDays } from '../constants/update-manager.settings';
import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import { UpdateManagerRunsRepository } from '../repositories/update-manager-runs.repository';

import { UpdateManagerService } from './update-manager.service';

/** A run without host contact for this long (service gone or unreachable) is failed. */
const UNREACHABLE_RUN_TIMEOUT_MS = 24 * 60 * 60 * 1000;

/**
 * Update Manager jobs: `check-updates` refreshes the summary of every service with the add-on (pending / security
 * counts, reboot need, automatic updates) and applies the run retention; `sync-runs` finishes detached runs that ended
 * on their host (webhooks fire once per run).
 */
@Injectable()
export class UpdateManagerCollectService {
  private readonly logger = new Logger(UpdateManagerCollectService.name);

  constructor(
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly nodeExecution: NodeExecutionService,
    private readonly runsRepository: UpdateManagerRunsRepository,
    private readonly updateManagerService: UpdateManagerService,
  ) {}

  async checkTenant(ctx: ContributorJobContext): Promise<void> {
    const retentionDays = updateManagerRunRetentionDays();

    await this.runsRepository.deleteFinishedBefore(new Date(ctx.now.getTime() - retentionDays * 86_400_000));

    const items = await this.eligibleItems();

    await mapWithConcurrency(items, updateManagerCheckConcurrency(), async (item) => {
      try {
        await this.updateManagerService.checkItem(item, retentionDays);
      } catch (error: unknown) {
        await this.updateManagerService.notifyCollectionFailed(item.subscriptionId, item.id, error);
      }
    });
  }

  async syncRuns(ctx: ContributorJobContext): Promise<void> {
    const running = await this.runsRepository.findRunning();

    if (running.length === 0) return;

    const byItem = new Map<string, UpdateManagerRunEntity[]>();

    for (const run of running) {
      byItem.set(run.subscriptionItemId, [...(byItem.get(run.subscriptionItemId) ?? []), run]);
    }

    for (const [itemId, runs] of byItem) {
      const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, runs[0].subscriptionId);

      try {
        if (item && (await this.nodeExecution.canExecute(item))) {
          await this.updateManagerService.syncRunsForItem(item, runs);
          continue;
        }
      } catch (error: unknown) {
        this.logger.warn(
          `Update Manager run sync failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }

      for (const run of runs) {
        if (!item || ctx.now.getTime() - run.startedAt.getTime() > UNREACHABLE_RUN_TIMEOUT_MS) {
          await this.updateManagerService.failRun(run, 'The server could not be reached to finish this task.');
        }
      }
    }
  }

  private async eligibleItems(): Promise<SubscriptionItemEntity[]> {
    const items = await this.subscriptionItemsRepository.findLiveProvisionedWithSshKey();
    const addonBySubscription = new Map<string, boolean>();
    const eligible: SubscriptionItemEntity[] = [];

    for (const item of items) {
      if (!(await this.hasActiveAddon(item.subscriptionId, addonBySubscription))) continue;

      if (!(await this.nodeExecution.canExecute(item))) continue;

      eligible.push(item);
    }

    return eligible;
  }

  private async hasActiveAddon(subscriptionId: string, cache: Map<string, boolean>): Promise<boolean> {
    const cached = cache.get(subscriptionId);

    if (cached !== undefined) return cached;

    const rows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
    const active = rows.some(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === UPDATE_MANAGER_MODULE_KEY,
    );

    cache.set(subscriptionId, active);

    return active;
  }
}

async function mapWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  if (items.length === 0) return;

  let next = 0;
  const lanes = Math.max(1, Math.min(limit, items.length));

  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (next < items.length) {
        const current = next;

        next += 1;
        await worker(items[current]);
      }
    }),
  );
}
