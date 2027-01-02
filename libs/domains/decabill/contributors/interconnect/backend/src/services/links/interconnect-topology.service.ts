import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import type { InterconnectLinkEntity } from '../../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../../entities/interconnect-network.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../../repositories/interconnect-networks.repository';
import type {
  DesiredLinkPair,
  InterconnectTopologyChange,
  UnderlayEndpointInfo,
} from '../../types/interconnect-topology.types';
import { allocateInterfaceName } from '../../utils/interconnect-allocation.utils';
import { resolveLinkTransport, rotatePskOnRebuild } from '../../utils/interconnect-link-parameters.utils';
import { itemIdsOf, linkSignature, transportParametersComplete } from '../../utils/interconnect-links.utils';
import { computeDesiredLinks, diffLinks } from '../../utils/interconnect-topology.utils';

import { InterconnectHostUsageService } from './interconnect-host-usage.service';
import { InterconnectUnderlayService } from './interconnect-underlay.service';

/**
 * Materializes the link rows of a network from its members (full mesh / hub and spoke, see `computeDesiredLinks`):
 * creates missing links (interface name, ports, VNI / GRE key, underlay from the cached host state), removes links no
 * longer wanted and refreshes transport / underlay of links the customer did not pin. Database only: the reconciler
 * applies the host side.
 */
@Injectable()
export class InterconnectTopologyService {
  constructor(
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly underlay: InterconnectUnderlayService,
    private readonly hostUsage: InterconnectHostUsageService,
  ) {}

  /** Desired link pairs of the network's members (limit checks before a change). */
  desiredPairs(members: readonly InterconnectMemberEntity[]): DesiredLinkPair[] {
    return computeDesiredLinks(members.map((member) => ({ ...member })));
  }

  async syncNetwork(networkId: string): Promise<InterconnectTopologyChange> {
    const network = await this.networksRepository.findById(networkId);

    if (!network) return { created: [], removed: [], updated: [], itemIds: [] };

    const members = await this.membersRepository.listByNetworkId(networkId);
    const meshLinks = (await this.linksRepository.listByNetworkId(networkId)).filter((link) => !link.peeringId);
    const diff = diffLinks(meshLinks, this.desiredPairs(members));
    const byId = new Map(members.map((member) => [member.id, member]));
    const endpoints = await this.underlay.endpointInfos(members);
    const created: InterconnectLinkEntity[] = [];
    const updated: InterconnectLinkEntity[] = [];

    await this.linksRepository.deleteByIds(diff.remove.map((link) => link.id));

    for (const pair of diff.create) {
      const a = byId.get(pair.memberAId);
      const b = byId.get(pair.memberBId);

      if (!a || !b) continue;

      // Saved one by one: the next link of the same host must see this link's interface name and ports.
      created.push(await this.linksRepository.save(await this.buildLink(network, a, b, endpoints, null)));
    }

    for (const link of diff.keep) {
      const a = byId.get(link.memberAId);
      const b = byId.get(link.memberBId);

      if (a && b && (await this.refreshLink(network, link, a, b, endpoints))) updated.push(link);
    }

    await this.linksRepository.saveMany(updated);

    return {
      created,
      removed: diff.remove,
      updated,
      itemIds: itemIdsOf([...created, ...diff.remove, ...updated], byId),
    };
  }

  /**
   * Link between the gateways of an accepted peering (WireGuard only: it crosses customers). `networkId` is network A.
   */
  async createPeeringLink(
    network: InterconnectNetworkEntity,
    peeringId: string,
    gatewayA: InterconnectMemberEntity,
    gatewayB: InterconnectMemberEntity,
  ): Promise<InterconnectLinkEntity> {
    const endpoints = await this.underlay.endpointInfos([gatewayA, gatewayB]);
    const [first, second] = gatewayA.id < gatewayB.id ? [gatewayA, gatewayB] : [gatewayB, gatewayA];
    const link = await this.buildLink(
      { ...network, defaultTransport: 'wireguard' },
      first,
      second,
      endpoints,
      peeringId,
    );

    return await this.linksRepository.save(link);
  }

  /** Re-chooses underlay / endpoints of unpinned links ending in the members (host state changed). */
  async refreshLinksOf(memberIds: readonly string[]): Promise<InterconnectTopologyChange> {
    const links = await this.linksRepository.listByMemberIds(memberIds);
    const memberIdsOfLinks = [...new Set(links.flatMap((link) => [link.memberAId, link.memberBId]))];
    const members = await this.membersRepository.listByIds(memberIdsOfLinks);
    const byId = new Map(members.map((member) => [member.id, member]));
    const networks = new Map(
      (await this.networksRepository.listByIds([...new Set(links.map((link) => link.networkId))])).map((network) => [
        network.id,
        network,
      ]),
    );
    const endpoints = await this.underlay.endpointInfos(members);
    const updated: InterconnectLinkEntity[] = [];

    for (const link of links) {
      const network = networks.get(link.networkId);
      const a = byId.get(link.memberAId);
      const b = byId.get(link.memberBId);

      if (!network || !a || !b) continue;

      const effective = link.peeringId ? { ...network, defaultTransport: 'wireguard' as const } : network;

      if (await this.refreshLink(effective, link, a, b, endpoints)) updated.push(link);
    }

    await this.linksRepository.saveMany(updated);

    return { created: [], removed: [], updated, itemIds: itemIdsOf(updated, byId) };
  }

  private async buildLink(
    network: Pick<InterconnectNetworkEntity, 'id' | 'defaultTransport'>,
    a: InterconnectMemberEntity,
    b: InterconnectMemberEntity,
    endpoints: ReadonlyMap<string, UnderlayEndpointInfo>,
    peeringId: string | null,
  ): Promise<InterconnectLinkEntity> {
    const id = randomUUID();
    const transport = resolveLinkTransport(network.defaultTransport, a.kind, b.kind);
    const host = await this.hostUsage.collectUsage([a, b]);
    const interfaceName = allocateInterfaceName(id, host.interfaces);

    if (!interfaceName) throw new Error('No free interface name');

    const link = this.linksRepository.build({
      id,
      networkId: network.id,
      peeringId,
      memberAId: a.id,
      memberBId: b.id,
      transport,
      underlay: 'public',
      interfaceName,
    });

    this.underlay.applyUnderlay(link, a, b, endpoints);
    this.hostUsage.allocateTransportParameters(link, a, b, host);

    return link;
  }

  /**
   * Transport (unless pinned) and underlay (unless pinned) of an existing link; true when something changed (the link
   * is rebuilt on the hosts, so its pre-shared key rotates).
   */
  private async refreshLink(
    network: Pick<InterconnectNetworkEntity, 'defaultTransport'>,
    link: InterconnectLinkEntity,
    a: InterconnectMemberEntity,
    b: InterconnectMemberEntity,
    endpoints: ReadonlyMap<string, UnderlayEndpointInfo>,
  ): Promise<boolean> {
    const before = linkSignature(link);

    if (!link.transportPinned) {
      link.transport = resolveLinkTransport(network.defaultTransport, a.kind, b.kind);
    }

    this.underlay.applyUnderlay(link, a, b, endpoints, link.underlayPinned ? link.underlay : undefined);

    if (linkSignature(link) === before && transportParametersComplete(link, a, b)) return false;

    this.hostUsage.allocateTransportParameters(link, a, b, await this.hostUsage.collectUsage([a, b], link.id));

    const changed = linkSignature(link) !== before;

    // A rebuilt link (transport, underlay, endpoints, ports) gets a new pre-shared key.
    if (changed) rotatePskOnRebuild(link, a.kind, b.kind);

    return changed;
  }
}
