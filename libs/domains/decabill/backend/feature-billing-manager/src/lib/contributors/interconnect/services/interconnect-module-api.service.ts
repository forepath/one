import { Injectable } from '@nestjs/common';

import { INTERCONNECT_MIN_MTU } from '../constants/interconnect.constants';
import { interconnectOverlayPoolV4 } from '../constants/interconnect.settings';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectNetworkUsePort } from '../entities/interconnect-network-use.entity';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from '../repositories/interconnect-network-uses.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../repositories/interconnect-peerings.repository';
import { InterconnectSubnetsRepository } from '../repositories/interconnect-subnets.repository';
import { linkMtu } from '../utils/interconnect-topology.utils';

import { InterconnectAccessService, type InterconnectAccessOptions } from './interconnect-access.service';
import { InterconnectNetworksService } from './interconnect-networks.service';
import { InterconnectReconcilerService } from './interconnect-reconciler.service';

export interface InterconnectNetworkInfo {
  id: string;
  userId: string;
  name: string;
  ipv4Cidr: string;
}

export interface InterconnectMemberInfo {
  memberId: string;
  networkId: string;
  itemId: string;
  address: string;
  status: InterconnectMemberEntity['status'];
}

export interface InterconnectNetworkUse {
  networkId: string;
  module: string;
  ref: string;
  label: string;
  memberIds: string[];
  ports: InterconnectNetworkUsePort[];
}

/**
 * Internal API of Interconnect for other add-on modules (inject it in a module that imports
 * InterconnectContributorModule). Like the Network Manager's module API there are no customer checks, except where
 * access options are passed: the calling add-on authorizes its users.
 */
@Injectable()
export class InterconnectModuleApi {
  constructor(
    private readonly networks: InterconnectNetworksRepository,
    private readonly members: InterconnectMembersRepository,
    private readonly links: InterconnectLinksRepository,
    private readonly subnets: InterconnectSubnetsRepository,
    private readonly peerings: InterconnectPeeringsRepository,
    private readonly uses: InterconnectNetworkUsesRepository,
    private readonly access: InterconnectAccessService,
    private readonly networksService: InterconnectNetworksService,
    private readonly reconciler: InterconnectReconcilerService,
  ) {}

  async listNetworks(userId: string): Promise<InterconnectNetworkInfo[]> {
    return (await this.networks.findByUserId(userId)).map(toInfo);
  }

  async findNetworks(networkIds: readonly string[]): Promise<InterconnectNetworkInfo[]> {
    return (await this.networks.findByIds([...new Set(networkIds)])).map(toInfo);
  }

  /** Servers of the networks (no external devices). */
  async serverMembers(networkIds: readonly string[]): Promise<InterconnectMemberInfo[]> {
    return (await this.members.findByNetworkIds(networkIds)).flatMap((member) =>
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

    await this.networksService.addServerMember(networkId, target, options);
  }

  /** Smallest MTU of the links of a network (what fits between any two of its servers). */
  async effectiveMtu(networkId: string): Promise<number> {
    const [network] = await this.networks.findByIds([networkId]);

    if (!network) return INTERCONNECT_MIN_MTU;

    const transports = new Set([
      network.defaultTransport,
      ...(await this.links.findByNetworkIds([networkId])).map((link) => link.transport),
    ]);

    return Math.min(...[...transports].map((transport) => linkMtu(transport, { networkMtu: network.mtu })));
  }

  /** Ranges nothing else may use: the overlay pool, every network of the tenant, announced and peered subnets. */
  async reservedCidrs(networkId: string): Promise<string[]> {
    const peerings = await this.peerings.findActiveByNetworkIds([networkId]);
    const networkIds = [
      ...new Set([
        networkId,
        ...peerings.flatMap((peering) => [peering.networkAId, peering.networkBId].filter((id): id is string => !!id)),
      ]),
    ];
    const [all, subnets] = await Promise.all([this.networks.findAllCidrs(), this.subnets.findByNetworkIds(networkIds)]);

    return [
      ...new Set([
        interconnectOverlayPoolV4(),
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

    if (changed) await this.reconciler.triggerNetwork(use.networkId);
  }

  /** Those of the servers that run the current traffic policy of their networks (from their last confirmed change). */
  async membersWithPolicy(members: ReadonlyArray<{ memberId: string; itemId: string }>): Promise<Set<string>> {
    const applied = await Promise.all(members.map((member) => this.reconciler.isApplied(member.itemId)));

    return new Set(members.filter((_, index) => applied[index]).map((member) => member.memberId));
  }

  async removeUse(module: string, ref: string): Promise<void> {
    const existing = await this.uses.findByRef(module, ref);

    if (!existing) return;

    await this.uses.deleteByRef(module, ref);

    if (existing.memberIds.length > 0) await this.reconciler.triggerNetwork(existing.networkId);
  }
}

function toInfo(network: InterconnectNetworkEntity): InterconnectNetworkInfo {
  return { id: network.id, userId: network.userId, name: network.name, ipv4Cidr: network.ipv4Cidr };
}

type UseState = { networkId: string; label: string; memberIds: string[]; ports: InterconnectNetworkUsePort[] };

function samePolicy(a: UseState, b: UseState): boolean {
  return (
    a.networkId === b.networkId &&
    JSON.stringify([...a.memberIds].sort()) === JSON.stringify([...b.memberIds].sort()) &&
    JSON.stringify(a.ports.map(portKey)) === JSON.stringify(b.ports.map(portKey))
  );
}

function sameUse(a: UseState, b: UseState): boolean {
  return a.label === b.label && samePolicy(a, b);
}

function portKey(port: InterconnectNetworkUsePort): string {
  return `${port.protocol}:${port.portFrom}-${port.portTo}`;
}
