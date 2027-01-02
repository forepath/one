import type { ContributorJobContext } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { NodeExecutionService } from '../../../services/node-execution.service';
import { NETWORK_MANAGER_MODULE_KEY } from '../constants/network-manager.constants';
import {
  networkManagerChangeRetentionMs,
  networkManagerCollectConcurrency,
} from '../constants/network-manager.settings';
import { NetworkManagerChangesRepository } from '../repositories/network-manager-changes.repository';
import type { NetworkHostState } from '../utils/network-manager-overview.utils';

import { NetworkManagerIpsService } from './network-manager-ips.service';
import { NetworkManagerService } from './network-manager.service';

/** Periodic job: summary and IDS / IPS per service, unconfirmed changes the host rolled back, change history retention. */
@Injectable()
export class NetworkManagerCollectService {
  private readonly logger = new Logger(NetworkManagerCollectService.name);

  constructor(
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly changesRepository: NetworkManagerChangesRepository,
    private readonly nodeExecution: NodeExecutionService,
    private readonly networkManager: NetworkManagerService,
    private readonly ips: NetworkManagerIpsService,
  ) {}

  async collectTenant(ctx: ContributorJobContext): Promise<void> {
    const items = await this.subscriptionItemsRepository.findLiveProvisionedWithSshKey();
    const eligible = await this.filterEligible(items);

    await mapWithConcurrency(eligible, networkManagerCollectConcurrency(), async (item) => {
      try {
        const state = await this.networkManager.collectItem(item);

        await this.collectIps(item, state);
      } catch (error: unknown) {
        await this.networkManager.notifyCollectionFailed(item.subscriptionId, item.id, error);
      }
    });

    // Tenant-wide, so the history of services whose add-on or subscription is gone is pruned as well.
    await this.changesRepository.deleteFinishedOlderThan(
      new Date(ctx.now.getTime() - networkManagerChangeRetentionMs()),
    );
  }

  /** A problem with IDS / IPS is not a failed collection of the network state. */
  private async collectIps(item: SubscriptionItemEntity, state: NetworkHostState): Promise<void> {
    try {
      await this.ips.collectItem(item, state);
    } catch (error: unknown) {
      this.logger.warn(
        `IDS / IPS collection of item ${item.id} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async filterEligible(items: SubscriptionItemEntity[]): Promise<SubscriptionItemEntity[]> {
    const cache = new Map<string, boolean>();
    const eligible: SubscriptionItemEntity[] = [];

    for (const item of items) {
      if (!item.providerReference?.trim() || !(await this.nodeExecution.canExecute(item))) {
        continue;
      }

      let active = cache.get(item.subscriptionId);

      if (active === undefined) {
        const rows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(item.subscriptionId);

        active = rows.some(
          (row) =>
            row.status === 'active' &&
            row.addon?.implementationType === 'module' &&
            row.addon.moduleKey === NETWORK_MANAGER_MODULE_KEY,
        );
        cache.set(item.subscriptionId, active);
      }

      if (active) eligible.push(item);
    }

    return eligible;
  }
}

async function mapWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const n = Math.max(1, Math.min(limit, items.length));

  if (items.length === 0) return;

  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const current = next;

        next += 1;
        await worker(items[current]);
      }
    }),
  );
}
