import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import { ConflictException, Inject, Injectable } from '@nestjs/common';

import type { InterconnectActionResultDto, InterconnectServiceOverviewDto } from '../dto/interconnect-services.dto';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import type { InterconnectAccessOptions } from '../types/interconnect-access.types';
import type { InterconnectWarning } from '../types/interconnect-warnings.types';
import { resolveInterconnectConfig } from '../utils/interconnect-config.utils';
import { toLinkDto, toMemberDto } from '../utils/interconnect-dto.utils';
import { interconnectWarning } from '../utils/interconnect-warnings.utils';

import { InterconnectAccessService } from './interconnect-access.service';
import { InterconnectAuditService } from './interconnect-audit.service';
import { InterconnectCollectService } from './links/interconnect-collect.service';
import { InterconnectHostService } from './reconcile/interconnect-host.service';
import { InterconnectQueueService } from './reconcile/interconnect-queue.service';
import { InterconnectToolingService } from './reconcile/interconnect-tooling.service';

/**
 * The "Interconnect" tab of a service: tooling, Network Manager readiness, memberships, links of this server with their
 * health and sync status (cached; `refresh` collects live), plus `retry` (tooling install again, reconcile).
 */
@Injectable()
export class InterconnectServiceOverviewService {
  constructor(
    private readonly access: InterconnectAccessService,
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(NETWORK_MANAGER_API) private readonly networkManager: NetworkManagerApi,
    private readonly host: InterconnectHostService,
    private readonly queue: InterconnectQueueService,
    private readonly tooling: InterconnectToolingService,
    private readonly collect: InterconnectCollectService,
    private readonly audit: InterconnectAuditService,
  ) {}

  async getOverview(
    subscriptionId: string,
    itemId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectServiceOverviewDto> {
    const target = await this.access.serviceTarget(subscriptionId, itemId, options);
    const [summary, members, readiness] = await Promise.all([
      this.summariesRepository.findByItemId(itemId),
      this.membersRepository.listByItemId(itemId),
      // Read path: never starts a Network Manager tooling install (the reconciler and `retry` do).
      this.networkManager.peekReadiness({ subscriptionId, itemId }),
    ]);
    const networks = new Map(
      (await this.networksRepository.listByIds([...new Set(members.map((member) => member.networkId))])).map(
        (network) => [network.id, network],
      ),
    );
    const links = await this.linksRepository.listByMemberIds(members.map((member) => member.id));
    const warnings: InterconnectWarning[] = [];

    if (summary && !summary.wireguardAvailable) {
      warnings.push(interconnectWarning('INTERCONNECT_WIREGUARD_UNAVAILABLE'));
    }

    if (summary?.frrForeign) {
      warnings.push(interconnectWarning('INTERCONNECT_FOREIGN_FRR_CONFIG'));
    }

    // Warnings of the last reconcile (e.g. peering prefixes dropped by the host's import filter).
    for (const warning of summary?.hostWarnings ?? []) {
      if (
        !warnings.some(
          (entry) => entry.code === warning.code && JSON.stringify(entry.params) === JSON.stringify(warning.params),
        )
      ) {
        warnings.push(warning);
      }
    }

    return {
      subscriptionId,
      itemId,
      toolingInstalled: !!summary?.toolingInstalled,
      toolingBusy: this.host.isToolingBusy(itemId),
      networkManagerReadiness: readiness,
      publicKey: summary?.publicKey ?? null,
      wireguardAvailable: summary?.wireguardAvailable ?? true,
      frrInstalled: !!summary?.frrInstalled,
      dockerDetected: !!summary?.dockerDetected,
      readOnly:
        !options.asAdmin &&
        resolveInterconnectConfig(target.moduleRow.addon?.configDefaultValues).customerAccess === 'read',
      memberships: members.flatMap((member) => {
        const network = networks.get(member.networkId);

        return network
          ? [
              {
                member: toMemberDto(member),
                network: {
                  id: network.id,
                  name: network.name,
                  ipv4Cidr: network.ipv4Cidr,
                  ipv6Cidr: network.ipv6Cidr,
                  mode: network.mode,
                },
              },
            ]
          : [];
      }),
      links: links.map((link) =>
        toLinkDto(
          link,
          options.asAdmin
            ? undefined
            : {
                localMemberIds: new Set(members.map((member) => member.id)),
                networkIdOf: (memberId) => members.find((member) => member.id === memberId)?.networkId ?? null,
              },
        ),
      ),
      lastCollectedAt: summary?.lastCollectedAt?.toISOString() ?? null,
      lastReconciledAt: summary?.lastReconciledAt?.toISOString() ?? null,
      error: summary?.error ?? null,
      warnings,
    };
  }

  /** Collects the server's link health now (live) and returns the overview. */
  async refresh(
    subscriptionId: string,
    itemId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectServiceOverviewDto> {
    const target = await this.access.serviceTarget(subscriptionId, itemId, options);

    try {
      await this.collect.collectItem(target.item);
    } catch {
      throw new ConflictException('Interconnect information is not available right now');
    }

    return await this.getOverview(subscriptionId, itemId, options);
  }

  /** Starts the tooling install again (after a failure) or reconciles the server in the background. */
  async retry(
    subscriptionId: string,
    itemId: string,
    options: InterconnectAccessOptions,
  ): Promise<InterconnectActionResultDto> {
    const target = await this.access.serviceTarget(subscriptionId, itemId, options);

    if (!options.asAdmin) {
      await this.access.assertWritable(target.subscription.userId, options);
    }

    const summary = await this.summariesRepository.findByItemId(itemId);

    if (!summary?.toolingInstalled) {
      await this.summariesRepository.upsert(itemId, subscriptionId, {});
      this.tooling.ensureTooling(target.item, target.subscription.userId);
    } else {
      // Forces a host change on the next reconcile (e.g. after manual changes on the server).
      await this.summariesRepository.upsert(itemId, subscriptionId, { appliedHash: null, error: null });
      this.queue.trigger([itemId], 0);
    }

    await this.audit.record(target.subscription.userId, options, {
      resourceType: 'service',
      action: 'retry',
      resourceId: itemId,
      subscriptionId,
      itemId,
    });

    return { queued: true };
  }
}
