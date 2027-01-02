import {
  ADDON_READINESS,
  type AddonReadinessApi,
  isLiveAccessibleSubscriptionStatus,
  ProvisioningStatus,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { JOIN_INTERVAL_MS } from '../../constants/interconnect-join.constants';
import { JOIN_TIMEOUT_MS } from '../../constants/interconnect-join.constants';
import { INTERCONNECT_REQUIRED_MODULE_KEY } from '../../constants/interconnect.constants';
import { INTERCONNECT_SETTINGS } from '../../constants/interconnect.settings';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type { InterconnectReconcileOutcome } from '../../types/interconnect-reconcile.types';
import { findInterconnectRow } from '../../utils/interconnect-config.utils';
import { conflictMessage } from '../../utils/interconnect-errors.utils';

import { InterconnectQueueService } from './interconnect-queue.service';
import { InterconnectReconcilerService } from './interconnect-reconciler.service';
import { InterconnectToolingService } from './interconnect-tooling.service';

/** Waits until Network is ready on a server, then lets it join. */
@Injectable()
export class InterconnectJoinService {
  private readonly logger = new Logger(InterconnectJoinService.name);
  private readonly joins = new Map<string, AbortController>();

  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_READINESS) private readonly addonReadiness: AddonReadinessApi,
    private readonly reconciler: InterconnectReconcilerService,
    private readonly queue: InterconnectQueueService,
    private readonly tooling: InterconnectToolingService,
  ) {}

  onModuleDestroy(): void {
    for (const join of this.joins.values()) join.abort();

    this.joins.clear();
  }

  /**
   * Non-blocking join after provisioning (decision 3): waits in the background for the Network Manager's readiness
   * (its install can take 20 minutes, longer than a config-change job may run), then reconciles the server (tooling
   * install, mesh). The reconcile job catches up when the process restarts meanwhile.
   */
  scheduleJoin(subscriptionId: string, itemId: string): void {
    const tenantId = getTenantIdOrDefault();
    const key = `${tenantId}:${itemId}`;

    this.joins.get(key)?.abort();

    const controller = new AbortController();

    this.joins.set(key, controller);
    void runWithTenantId(tenantId, async () => {
      try {
        const state = await this.addonReadiness.whenReady(subscriptionId, itemId, INTERCONNECT_REQUIRED_MODULE_KEY, {
          timeoutMs: JOIN_TIMEOUT_MS,
          intervalMs: JOIN_INTERVAL_MS,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (state === 'ready') await this.prepareItem(subscriptionId, itemId);
      } catch (error: unknown) {
        this.logger.warn(`Interconnect join of item ${itemId} failed: ${conflictMessage(error)}`);
      } finally {
        if (this.joins.get(key) === controller) this.joins.delete(key);
      }
    });
  }

  /**
   * After the Network Manager is ready: installs the tooling (also without memberships, so the host key exists before
   * the server joins a network), else reconciles the server.
   */
  async prepareItem(subscriptionId: string, itemId: string): Promise<InterconnectReconcileOutcome> {
    const [subscription, item, summary] = await Promise.all([
      this.subscriptions.findById(subscriptionId),
      this.services.findByIdAndSubscriptionId(itemId, subscriptionId),
      this.summariesRepository.findByItemId(itemId),
    ]);

    if (!subscription || !item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || item.suspendedAt) {
      return 'skipped';
    }

    if (!summary) await this.summariesRepository.upsert(itemId, subscriptionId, {});

    if (!summary?.toolingInstalled) {
      const members = (await this.membersRepository.listByItemId(itemId)).filter((member) => member.kind === 'server');

      return await this.tooling.startToolingInstall(item, members, subscription.userId);
    }

    return await this.reconciler.reconcileItem(itemId);
  }

  cancelJoin(itemId: string): void {
    const key = `${getTenantIdOrDefault()}:${itemId}`;

    this.joins.get(key)?.abort();
    this.joins.delete(key);
  }

  /** Job: every server with a membership (and every server that still has a host bundle) of the tenant. */
  async reconcileTenant(): Promise<void> {
    const itemIds = await this.membersRepository.listDistinctItemIds();
    let next = 0;
    const workers = Array.from(
      { length: Math.max(1, Math.min(INTERCONNECT_SETTINGS.values.collectConcurrency, itemIds.length)) },
      async () => {
        while (next < itemIds.length) {
          const itemId = itemIds[next];

          next += 1;

          // Same per-server queue as triggered reconciles: never two reconciles of one server at a time.
          await this.queue.reconcileNow(`${getTenantIdOrDefault()}:${itemId}`, itemId);
        }
      },
    );

    await Promise.all(workers);
    await this.resumePendingJoins(await this.summariesRepository.listWithoutTooling());
    await this.purgeEndedSummaries();
  }

  /**
   * Joins only live in process memory: after a restart (or a lost join) the job restarts the wait for every server
   * whose tooling is not installed yet. A join that is still running in this process is left alone.
   */
  private async resumePendingJoins(rows: ReadonlyArray<{ itemId: string; subscriptionId: string }>): Promise<void> {
    const tenantId = getTenantIdOrDefault();

    for (const row of rows) {
      if (this.joins.has(`${tenantId}:${row.itemId}`)) continue;

      const subscription = await this.subscriptions.findById(row.subscriptionId);

      // Rows of ended subscriptions (e.g. withdrawn after Interconnect was removed) are left over: deleted.
      if (!subscription || !isLiveAccessibleSubscriptionStatus(subscription.status)) {
        await this.summariesRepository.deleteByItemId(row.itemId);
        continue;
      }

      // Only servers that still have Interconnect wait for their tooling.
      if (!findInterconnectRow(await this.subscriptionAddons.findActiveBySubscriptionId(row.subscriptionId))) {
        continue;
      }

      this.scheduleJoin(row.subscriptionId, row.itemId);
    }
  }

  /** Summary rows of servers whose subscription ended (tooling installed, Interconnect removed before) are deleted. */
  private async purgeEndedSummaries(): Promise<void> {
    for (const row of await this.summariesRepository.listItems()) {
      const subscription = await this.subscriptions.findById(row.subscriptionId);

      if (!subscription || !isLiveAccessibleSubscriptionStatus(subscription.status)) {
        await this.summariesRepository.deleteByItemId(row.itemId);
      }
    }
  }
}
