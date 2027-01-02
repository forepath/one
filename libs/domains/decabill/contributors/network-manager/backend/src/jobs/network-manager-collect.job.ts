import type { NetworkHostState } from '@decabill/network-manager-api';
import {
  type ContributorJobContext,
  NODE_EXECUTION,
  type NodeExecutionApi,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { NETWORK_MANAGER_MODULE_KEY } from '../constants/network-manager.constants';
import { NETWORK_MANAGER_SETTINGS } from '../constants/network-manager.settings';
import { NetworkManagerChangesRepository } from '../repositories/network-manager-changes.repository';
import { NetworkManagerIpsCollectService } from '../services/ips/network-manager-ips-collect.service';
import { NetworkManagerFailuresService } from '../services/network-manager-failures.service';
import { NetworkManagerOverviewService } from '../services/network-manager-overview.service';
import { mapWithConcurrency } from '../utils/concurrency.utils';

/** Periodic job: summary and IDS / IPS per service, unconfirmed changes the host rolled back, change history retention. */
@Injectable()
export class NetworkManagerCollectJob {
  private readonly logger = new Logger(NetworkManagerCollectJob.name);

  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    private readonly changesRepository: NetworkManagerChangesRepository,
    @Inject(NODE_EXECUTION) private readonly nodes: NodeExecutionApi,
    private readonly overview: NetworkManagerOverviewService,
    private readonly failures: NetworkManagerFailuresService,
    private readonly ipsCollect: NetworkManagerIpsCollectService,
  ) {}

  async run(ctx: ContributorJobContext): Promise<void> {
    const items = await this.services.findLiveProvisionedWithSshKey();
    const eligible = await this.filterEligible(items);

    await mapWithConcurrency(eligible, NETWORK_MANAGER_SETTINGS.values.collectConcurrency, async (item) => {
      try {
        const state = await this.overview.collectItem(item);

        await this.collectIps(item, state);
      } catch (error: unknown) {
        await this.failures.notifyCollectionFailed(item.subscriptionId, item.id, error);
      }
    });

    // Tenant-wide, so the history of services whose add-on or subscription is gone is pruned as well.
    await this.changesRepository.deleteFinishedOlderThan(
      new Date(ctx.now.getTime() - NETWORK_MANAGER_SETTINGS.values.changeRetentionDays * 86_400_000),
    );
  }

  /** A problem with IDS / IPS is not a failed collection of the network state. */
  private async collectIps(item: ServiceRecord, state: NetworkHostState): Promise<void> {
    try {
      await this.ipsCollect.collectItem(item, state);
    } catch (error: unknown) {
      this.logger.warn(
        `IDS / IPS collection of item ${item.id} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async filterEligible(items: ServiceRecord[]): Promise<ServiceRecord[]> {
    const cache = new Map<string, boolean>();
    const eligible: ServiceRecord[] = [];

    for (const item of items) {
      if (!item.providerReference?.trim() || !(await this.nodes.canExecute(item))) {
        continue;
      }

      let active = cache.get(item.subscriptionId);

      if (active === undefined) {
        const rows = await this.subscriptionAddons.findActiveBySubscriptionId(item.subscriptionId);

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
