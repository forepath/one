import { INTERCONNECT_USE_RELEASES } from '@decabill/interconnect-api';
import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import {
  type AddonGuardContext,
  type AddonGuardResult,
  type AddonReadiness,
  SERVICES,
  type ServicesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { INTERCONNECT_APPLY_COMMAND } from '../constants/host/interconnect-scripts.constants';
import { INTERCONNECT_IN_USE_CODE } from '../constants/interconnect-codes.constants';
import { INTERCONNECT_NM_OWNER_MODULE } from '../constants/interconnect.constants';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from '../repositories/interconnect-network-uses.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import { buildInterconnectTeardownFiles } from '../utils/host/interconnect-change-files.utils';
import { resolveInterconnectConfig } from '../utils/interconnect-config.utils';
import { errorMessage } from '../utils/interconnect-errors.utils';

import { InterconnectMembersService } from './networks/interconnect-members.service';
import { InterconnectHostService } from './reconcile/interconnect-host.service';
import { InterconnectJoinService } from './reconcile/interconnect-join.service';
import { InterconnectQueueService } from './reconcile/interconnect-queue.service';

/**
 * Add-on lifecycle of Interconnect: provisioning starts the non-blocking join (decision 3), deactivation leaves every
 * network and cleans the host through the Network Manager pipeline (tooling removed only with the uninstall flag),
 * subscription teardown is database only (the server is deleted right after).
 */
@Injectable()
export class InterconnectLifecycleService {
  private readonly logger = new Logger(InterconnectLifecycleService.name);

  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(NETWORK_MANAGER_API) private readonly networkManager: NetworkManagerApi,
    private readonly host: InterconnectHostService,
    private readonly members: InterconnectMembersService,
    private readonly queue: InterconnectQueueService,
    private readonly joins: InterconnectJoinService,
    private readonly usesRepository: InterconnectNetworkUsesRepository,
    private readonly registrations: Registrations,
  ) {}

  /** Provisioning: returns at once; the join waits for the Network Manager in the background. */
  async provision(subscriptionId: string, itemId: string | undefined): Promise<void> {
    if (!itemId) {
      this.logger.warn(`Interconnect activation without a service item (subscription ${subscriptionId})`);

      return;
    }

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) return;

    await this.summariesRepository.upsert(itemId, subscriptionId, {});
    this.joins.scheduleJoin(subscriptionId, itemId);
  }

  /** Interconnect stays while another add-on uses the server's membership (e.g. the server is part of a swarm). */
  async canDeactivate(ctx: AddonGuardContext): Promise<AddonGuardResult> {
    const members = ctx.subscriptionItemId
      ? await this.membersRepository.listByItemId(ctx.subscriptionItemId)
      : ctx.subscriptionId
        ? await this.membersRepository.listBySubscriptionId(ctx.subscriptionId)
        : [];
    const memberIds = new Set(members.map((member) => member.id));
    const uses =
      (await this.usesRepository.listByNetworkIds([...new Set(members.map((member) => member.networkId))])) ?? [];
    const use = uses.find((entry) => entry.memberIds.some((id) => memberIds.has(id)));

    return use
      ? { allowed: false, code: INTERCONNECT_IN_USE_CODE, message: `The server is used by ${use.label}` }
      : { allowed: true };
  }

  async teardown(params: {
    subscriptionId: string;
    itemId?: string;
    reason?: 'deactivation' | 'subscription-teardown';
    configDefaults?: Record<string, string> | null;
  }): Promise<void> {
    const itemIds = params.itemId
      ? [params.itemId]
      : [
          ...new Set(
            (await this.membersRepository.listBySubscriptionId(params.subscriptionId))
              .map((member) => member.itemId)
              .filter((id): id is string => !!id),
          ),
        ];

    for (const itemId of itemIds) {
      this.joins.cancelJoin(itemId);

      if (params.reason === 'subscription-teardown') await this.releaseUses(itemId);

      const peers = await this.members.leaveAllNetworks(itemId, params.reason ?? 'deactivation');

      this.queue.trigger(peers);

      if (params.reason === 'subscription-teardown') {
        // The server is deleted right after: database rows only.
        await this.networkManager
          .deleteOwnedRows({ subscriptionId: params.subscriptionId, itemId }, INTERCONNECT_NM_OWNER_MODULE)
          .catch((error: unknown) =>
            this.logger.warn(`Interconnect rows of item ${itemId} not removed: ${errorMessage(error)}`),
          );
        await this.summariesRepository.deleteByItemId(itemId);
        continue;
      }

      await this.cleanHost(
        params.subscriptionId,
        itemId,
        resolveInterconnectConfig(params.configDefaults).uninstallOnDeactivation,
      );
    }
  }

  /** Readiness of Interconnect itself (dependents of Interconnect, if any): tooling installed. */
  async readiness(itemId: string): Promise<AddonReadiness> {
    if ((await this.summariesRepository.findByItemId(itemId))?.toolingInstalled) return 'ready';

    if (this.host.toolingRunKind(itemId) === 'install') return 'pending';

    return this.host.toolingFailure(itemId) ? 'failed' : 'pending';
  }

  async summary(itemId: string): Promise<Record<string, unknown>> {
    const [summary, members] = await Promise.all([
      this.summariesRepository.findByItemId(itemId),
      this.membersRepository.listByItemId(itemId),
    ]);
    const links = await this.linksRepository.listByMemberIds(members.map((member) => member.id));

    return {
      toolingInstalled: summary?.toolingInstalled ?? false,
      wireguardAvailable: summary?.wireguardAvailable ?? true,
      networkCount: members.length,
      linkCount: links.length,
      linksUp: links.filter((link) => link.status === 'up').length,
      lastCollectedAt: summary?.lastCollectedAt ?? null,
    };
  }

  /** Other add-ons take the server out in order before it loses its networks. Never throws: the service ends anyway. */
  private async releaseUses(itemId: string): Promise<void> {
    for (const { value } of this.registrations.contributions(INTERCONNECT_USE_RELEASES)) {
      await value.releaseServer(itemId).catch(() => undefined);
    }
  }

  /**
   * Deactivation: removes every `dic-*` link, the policy table, the FRR configuration and the owned Network Manager
   * openings through one pipeline change (best effort: the add-on goes anyway); the tooling only with the flag.
   */
  private async cleanHost(subscriptionId: string, itemId: string, uninstall: boolean): Promise<void> {
    const summary = await this.summariesRepository.findByItemId(itemId);

    if (summary?.toolingInstalled) {
      try {
        await this.networkManager.removeOwned({ subscriptionId, itemId }, INTERCONNECT_NM_OWNER_MODULE, undefined, {
          kind: 'interconnect.teardown',
          details: { itemId },
          files: buildInterconnectTeardownFiles(),
          apply: INTERCONNECT_APPLY_COMMAND,
          rollback: INTERCONNECT_APPLY_COMMAND,
        });
        await this.summariesRepository.upsert(itemId, subscriptionId, { appliedHash: null });
      } catch (error: unknown) {
        this.logger.warn(`Interconnect host cleanup of item ${itemId} failed: ${errorMessage(error)}`);
      }
    }

    if (!uninstall) return;

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) return;

    try {
      await this.host.assertReachable(item);
      // Background (package manager can take minutes): the deactivation must not wait for it.
      this.host.startTooling(item, 'uninstall', {
        onDone: async () => {
          await this.summariesRepository.deleteByItemId(itemId);
        },
      });
    } catch (error: unknown) {
      this.logger.warn(`Interconnect uninstall on deactivation skipped for item ${itemId}: ${errorMessage(error)}`);
    }
  }
}
