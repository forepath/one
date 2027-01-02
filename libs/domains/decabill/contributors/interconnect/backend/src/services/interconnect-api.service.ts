import type {
  InterconnectApi,
  InterconnectMemberInfo,
  InterconnectNetworkInfo,
  InterconnectNetworkUse,
} from '@decabill/interconnect-api';
import { Injectable } from '@nestjs/common';

import { INTERCONNECT_MIN_MTU } from '../constants/interconnect-ranges.constants';
import { INTERCONNECT_SETTINGS } from '../constants/interconnect.settings';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from '../repositories/interconnect-network-uses.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../repositories/interconnect-peerings.repository';
import { InterconnectSubnetsRepository } from '../repositories/interconnect-subnets.repository';
import type { InterconnectAccessOptions } from '../types/interconnect-access.types';
import { linkMtu } from '../utils/interconnect-link-parameters.utils';
import { samePolicy, sameUse, toInfo } from '../utils/interconnect-uses.utils';

import { InterconnectAccessService } from './interconnect-access.service';
import { InterconnectServerMembersService } from './networks/interconnect-server-members.service';
import { InterconnectDesiredStateService } from './reconcile/interconnect-desired-state.service';
import { InterconnectQueueService } from './reconcile/interconnect-queue.service';

/** What other add-ons can ask of Interconnect, see {@link InterconnectApi}. */
@Injectable()
export class InterconnectApiService implements InterconnectApi {
  constructor(
    private readonly networks: InterconnectNetworksRepository,
    private readonly members: InterconnectMembersRepository,
    private readonly links: InterconnectLinksRepository,
    private readonly subnets: InterconnectSubnetsRepository,
    private readonly peerings: InterconnectPeeringsRepository,
    private readonly uses: InterconnectNetworkUsesRepository,
    private readonly access: InterconnectAccessService,
    private readonly serverMembersService: InterconnectServerMembersService,
    private readonly queue: InterconnectQueueService,
    private readonly desiredState: InterconnectDesiredStateService,
  ) {}

  async listNetworks(userId: string): Promise<InterconnectNetworkInfo[]> {
    return (await this.networks.listByUserId(userId)).map(toInfo);
  }

  async listNetworksByIds(networkIds: readonly string[]): Promise<InterconnectNetworkInfo[]> {
    return (await this.networks.listByIds([...new Set(networkIds)])).map(toInfo);
  }

  /** Servers of the networks (no external devices). */
  async serverMembers(networkIds: readonly string[]): Promise<InterconnectMemberInfo[]> {
    return (await this.members.listByNetworkIds(networkIds)).flatMap((member) =>
      member.kind === 'server' && member.itemId
        ? [
            {
              memberId: member.id,
              networkId: member.networkId,
              itemId: member.itemId,
              address: member.ipv4Address,
              status: member.status,
            },
          ]
        : [],
    );
  }

  /** Whether the customer may add servers to networks (not read-only, Interconnect active somewhere). */
  async canAddMembers(userId: string): Promise<boolean> {
    const state = await this.access.customerState(userId, { userId });

    return !state.readOnly && !state.serviceRequired;
  }

  /** Adds a server to a network unless it is a member already, with every check of the API. */
  async ensureMember(
    networkId: string,
    target: { subscriptionId: string; itemId: string },
    options: InterconnectAccessOptions,
  ): Promise<void> {
    if (await this.members.findByNetworkIdAndItemId(networkId, target.itemId)) return;

    await this.serverMembersService.addServerMember(networkId, target, options);
  }

  /** Smallest MTU of the links of a network (what fits between any two of its servers). */
  async effectiveMtu(networkId: string): Promise<number> {
    const [network] = await this.networks.listByIds([networkId]);

    if (!network) return INTERCONNECT_MIN_MTU;

    const transports = new Set([
      network.defaultTransport,
      ...(await this.links.listByNetworkIds([networkId])).map((link) => link.transport),
    ]);

    return Math.min(...[...transports].map((transport) => linkMtu(transport, { networkMtu: network.mtu })));
  }

  /** Ranges nothing else may use: the overlay pool, every network of the tenant, announced and peered subnets. */
  async reservedCidrs(networkId: string): Promise<string[]> {
    const peerings = await this.peerings.listActiveByNetworkIds([networkId]);
    const networkIds = [
      ...new Set([
        networkId,
        ...peerings.flatMap((peering) => [peering.networkAId, peering.networkBId].filter((id): id is string => !!id)),
      ]),
    ];
    const [all, subnets] = await Promise.all([this.networks.listCidrs(), this.subnets.listByNetworkIds(networkIds)]);

    return [
      ...new Set([
        INTERCONNECT_SETTINGS.values.overlayPoolV4,
        ...all.map((network) => network.ipv4Cidr),
        ...subnets.map((subnet) => subnet.cidr),
        ...peerings.flatMap((peering) => [...peering.prefixesA, ...peering.prefixesB]),
      ]),
    ];
  }

  /**
   * Records (or updates) what the add-on runs on a network and opens its ports between the given members. The servers
   * take the change over in the background: ask {@link membersWithPolicy} before relying on it.
   */
  async setUse(use: InterconnectNetworkUse): Promise<void> {
    const existing = await this.uses.findByRef(use.module, use.ref);
    const memberIds = [...new Set(use.memberIds)].sort();
    const next = { networkId: use.networkId, label: use.label.slice(0, 128), memberIds, ports: use.ports };

    if (existing && sameUse(existing, next)) return;

    await this.uses.upsert({ ...next, moduleKey: use.module, ref: use.ref });

    const changed = existing ? !samePolicy(existing, next) : memberIds.length > 0;

    if (changed) await this.queue.triggerNetwork(use.networkId);
  }

  /** Those of the servers that run the current traffic policy of their networks (from their last confirmed change). */
  async membersWithPolicy(members: ReadonlyArray<{ memberId: string; itemId: string }>): Promise<Set<string>> {
    const applied = await Promise.all(members.map((member) => this.desiredState.isApplied(member.itemId)));

    return new Set(members.filter((_, index) => applied[index]).map((member) => member.memberId));
  }

  async removeUse(module: string, ref: string): Promise<void> {
    const existing = await this.uses.findByRef(module, ref);

    if (!existing) return;

    await this.uses.deleteByRef(module, ref);

    if (existing.memberIds.length > 0) await this.queue.triggerNetwork(existing.networkId);
  }
}
