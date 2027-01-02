import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import type {
  AddonGuardContext,
  AddonGuardResult,
  AddonReadiness,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { INTERCONNECT_IN_USE_CODE, INTERCONNECT_NM_OWNER_MODULE } from '../constants/interconnect.constants';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from '../repositories/interconnect-network-uses.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import { resolveInterconnectConfig } from '../utils/interconnect-config.utils';
import { INTERCONNECT_APPLY_COMMAND, buildInterconnectTeardownFiles } from '../utils/interconnect-scripts.utils';
import { releaseInterconnectUses } from '../utils/interconnect-use-release.utils';

import { InterconnectHostService } from './interconnect-host.service';
import { InterconnectNetworksService } from './interconnect-networks.service';
import { InterconnectReconcilerService } from './interconnect-reconciler.service';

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
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    @Optional() @Inject(NETWORK_MANAGER_API) private readonly networkManager: NetworkManagerApi,
    private readonly host: InterconnectHostService,
    private readonly networks: InterconnectNetworksService,
    private readonly reconciler: InterconnectReconcilerService,
    @Optional() private readonly usesRepository?: InterconnectNetworkUsesRepository,
  ) {}

  /** Provisioning: returns at once; the join waits for the Network Manager in the background. */
  async provision(subscriptionId: string, itemId: string | undefined): Promise<void> {
    if (!itemId) {
      this.logger.warn(`Interconnect activation without a service item (subscription ${subscriptionId})`);

      return;
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) return;

    await this.summariesRepository.upsert(itemId, subscriptionId, {});
    this.reconciler.scheduleJoin(subscriptionId, itemId);
  }

  /** Interconnect stays while another add-on uses the server's membership (e.g. the server is part of a swarm). */
  async canDeactivate(ctx: AddonGuardContext): Promise<AddonGuardResult> {
    const members = ctx.subscriptionItemId
      ? await this.membersRepository.findByItemId(ctx.subscriptionItemId)
      : ctx.subscriptionId
        ? await this.membersRepository.findBySubscriptionId(ctx.subscriptionId)
        : [];
    const memberIds = new Set(members.map((member) => member.id));
    const uses =
      (await this.usesRepository?.findByNetworkIds([...new Set(members.map((member) => member.networkId))])) ?? [];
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
            (await this.membersRepository.findBySubscriptionId(params.subscriptionId))
              .map((member) => member.itemId)
              .filter((id): id is string => !!id),
          ),
        ];

    for (const itemId of itemIds) {
      this.reconciler.cancelJoin(itemId);

      if (params.reason === 'subscription-teardown') await releaseInterconnectUses(itemId);

      const peers = await this.networks.leaveAllNetworks(itemId, params.reason ?? 'deactivation');

      this.reconciler.trigger(peers);

      if (params.reason === 'subscription-teardown') {
        // The server is deleted right after: database rows only.
        await this.networkManager
          .deleteOwnedRows({ subscriptionId: params.subscriptionId, itemId }, INTERCONNECT_NM_OWNER_MODULE)
          .catch((error: unknown) =>
            this.logger.warn(`Interconnect rows of item ${itemId} not removed: ${message(error)}`),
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
      this.membersRepository.findByItemId(itemId),
    ]);
    const links = await this.linksRepository.findByMemberIds(members.map((member) => member.id));

    return {
      toolingInstalled: summary?.toolingInstalled ?? false,
      wireguardAvailable: summary?.wireguardAvailable ?? true,
      networkCount: members.length,
      linkCount: links.length,
      linksUp: links.filter((link) => link.status === 'up').length,
      lastCollectedAt: summary?.lastCollectedAt ?? null,
    };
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
        this.logger.warn(`Interconnect host cleanup of item ${itemId} failed: ${message(error)}`);
      }
    }

    if (!uninstall) return;

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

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
      this.logger.warn(`Interconnect uninstall on deactivation skipped for item ${itemId}: ${message(error)}`);
    }
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
