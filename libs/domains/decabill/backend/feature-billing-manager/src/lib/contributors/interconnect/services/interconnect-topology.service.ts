import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';

import type { HostTunnel } from '@decabill/network-manager-api';
import type { PortClaim } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { PortClaimsService } from '../../../contributor-host/port-claims.service';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import {
  INTERCONNECT_DISPLAY_NAME,
  INTERCONNECT_MODULE_KEY,
  type InterconnectTransport,
} from '../constants/interconnect.constants';
import { interconnectPortRange } from '../constants/interconnect.settings';
import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import type { InterconnectSummaryEntity } from '../entities/interconnect-summary.entity';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import {
  allocateGreKey,
  allocateInterfaceName,
  allocatePort,
  allocateVni,
} from '../utils/interconnect-allocation.utils';
import {
  chooseUnderlay,
  computeDesiredLinks,
  diffLinks,
  isPinActive,
  resolveLinkTransport,
  rotatePskOnRebuild,
  type DesiredLinkPair,
  type UnderlayEndpointInfo,
} from '../utils/interconnect-topology.utils';
import { interconnectWarning, type InterconnectWarning } from '../utils/interconnect-warnings.utils';

/** Result of a topology sync: links created / removed / changed and the servers whose host state changed. */
export interface InterconnectTopologyChange {
  created: InterconnectLinkEntity[];
  removed: InterconnectLinkEntity[];
  updated: InterconnectLinkEntity[];
  /** Server items with a changed host state (both ends of every touched link). */
  itemIds: string[];
}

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
    private readonly summariesRepository: InterconnectSummariesRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly portClaimsService: PortClaimsService,
  ) {}

  /** Desired link pairs of the network's members (limit checks before a change). */
  desiredPairs(members: readonly InterconnectMemberEntity[]): DesiredLinkPair[] {
    return computeDesiredLinks(members.map((member) => ({ ...member })));
  }

  async syncNetwork(networkId: string): Promise<InterconnectTopologyChange> {
    const network = await this.networksRepository.findById(networkId);

    if (!network) return { created: [], removed: [], updated: [], itemIds: [] };

    const members = await this.membersRepository.findByNetworkId(networkId);
    const meshLinks = (await this.linksRepository.findByNetworkId(networkId)).filter((link) => !link.peeringId);
    const diff = diffLinks(meshLinks, this.desiredPairs(members));
    const byId = new Map(members.map((member) => [member.id, member]));
    const endpoints = await this.endpointInfos(members);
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
    const endpoints = await this.endpointInfos([gatewayA, gatewayB]);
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

  /** UDP ports of the links that end on a server (for other add-ons that publish ports there). */
  async portClaims(itemId: string): Promise<PortClaim[]> {
    const memberIds = new Set((await this.membersRepository.findByItemId(itemId)).map((member) => member.id));
    const links = await this.linksRepository.findByMemberIds([...memberIds]);
    const ports = links.flatMap((link) => [
      memberIds.has(link.memberAId) ? link.portA : null,
      memberIds.has(link.memberBId) ? link.portB : null,
    ]);

    return [...new Set(ports)]
      .filter((port): port is number => port !== null)
      .map((port) => ({ protocol: 'udp', from: port, to: port, label: INTERCONNECT_DISPLAY_NAME }));
  }

  /** Tunnels that end on a server (IDS / IPS of the Network add-on never blocks them). */
  async tunnels(itemId: string): Promise<HostTunnel[]> {
    const memberIds = new Set((await this.membersRepository.findByItemId(itemId)).map((member) => member.id));
    const links = await this.linksRepository.findByMemberIds([...memberIds]);
    const sides = links.flatMap((link) => [
      ...(memberIds.has(link.memberAId) ? [{ link, port: link.portA, peer: link.endpointB }] : []),
      ...(memberIds.has(link.memberBId) ? [{ link, port: link.portB, peer: link.endpointA }] : []),
    ]);

    return sides.flatMap(({ link, port, peer }): HostTunnel[] => {
      if (link.transport === 'wireguard') return port === null ? [] : [{ protocol: 'udp', port, peer: null }];

      if (peer === null) return [];

      if (link.transport === 'vxlan') return port === null ? [] : [{ protocol: 'udp', port, peer }];

      return [{ protocol: 'gre', peer }];
    });
  }

  /** Re-chooses underlay / endpoints of unpinned links ending in the members (host state changed). */
  async refreshLinksOf(memberIds: readonly string[]): Promise<InterconnectTopologyChange> {
    const links = await this.linksRepository.findByMemberIds(memberIds);
    const memberIdsOfLinks = [...new Set(links.flatMap((link) => [link.memberAId, link.memberBId]))];
    const members = await this.membersRepository.findByIds(memberIdsOfLinks);
    const byId = new Map(members.map((member) => [member.id, member]));
    const networks = new Map(
      (await this.networksRepository.findByIds([...new Set(links.map((link) => link.networkId))])).map((network) => [
        network.id,
        network,
      ]),
    );
    const endpoints = await this.endpointInfos(members);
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

  /** Underlay inputs of server members (cached host state, else the provider's public IP) and external endpoints. */
  async endpointInfos(members: readonly InterconnectMemberEntity[]): Promise<Map<string, UnderlayEndpointInfo>> {
    const itemIds = [...new Set(members.map((member) => member.itemId).filter((id): id is string => !!id))];
    const summaries = new Map(
      (await this.summariesRepository.findByItemIds(itemIds)).map((summary) => [summary.itemId, summary]),
    );
    const result = new Map<string, UnderlayEndpointInfo>();

    for (const member of members) {
      if (member.kind === 'external') {
        result.set(member.id, { kind: 'external', endpointHost: member.endpointHost });
        continue;
      }

      const summary = member.itemId ? summaries.get(member.itemId) : undefined;
      let publicIpv4 = summary?.publicIpv4 ?? null;

      if (!publicIpv4 && member.itemId && member.subscriptionId) {
        const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(
          member.itemId,
          member.subscriptionId,
        );

        publicIpv4 = snapshotIpv4(item?.serverInfoSnapshot);
      }

      result.set(member.id, {
        kind: 'server',
        publicIpv4,
        publicIpv6: summary?.publicIpv6 ?? null,
        privateNetworks: privateUnderlays(summary),
      });
    }

    return result;
  }

  /**
   * Stale endpoint pins of links (the pinned address is no longer detected on the server: the link uses the automatic
   * choice until the pin is changed or the address is back).
   */
  async stalePinWarnings(
    links: readonly InterconnectLinkEntity[],
    members: readonly InterconnectMemberEntity[],
  ): Promise<InterconnectWarning[]> {
    const pinned = links.filter((link) => link.endpointPinA || link.endpointPinB);

    if (pinned.length === 0) return [];

    const byId = new Map(members.map((member) => [member.id, member]));
    const ends = pinned
      .flatMap((link) => [byId.get(link.memberAId), byId.get(link.memberBId)])
      .filter((member): member is InterconnectMemberEntity => !!member);
    const endpoints = await this.endpointInfos([...new Map(ends.map((member) => [member.id, member])).values()]);
    const warnings: InterconnectWarning[] = [];

    for (const link of pinned) {
      for (const [pin, memberId] of [
        [link.endpointPinA, link.memberAId],
        [link.endpointPinB, link.memberBId],
      ] as const) {
        const info = endpoints.get(memberId);

        // Only ends this viewer knows (the other customer's end of a peering link is not in `members`).
        if (!pin || !info || info.kind !== 'server') continue;

        if (!isPinActive(info, pin)) {
          warnings.push(interconnectWarning('INTERCONNECT_ENDPOINT_PIN_STALE', { linkId: link.id, address: pin }));
        }
      }
    }

    return warnings;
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
    const host = await this.hostUsage([a, b]);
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

    this.applyUnderlay(link, a, b, endpoints);
    this.allocateTransportParameters(link, a, b, host);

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

    this.applyUnderlay(link, a, b, endpoints, link.underlayPinned ? link.underlay : undefined);

    if (linkSignature(link) === before && transportParametersComplete(link, a, b)) return false;

    this.allocateTransportParameters(link, a, b, await this.hostUsage([a, b], link.id));

    const changed = linkSignature(link) !== before;

    // A rebuilt link (transport, underlay, endpoints, ports) gets a new pre-shared key.
    if (changed) rotatePskOnRebuild(link, a.kind, b.kind);

    return changed;
  }

  private applyUnderlay(
    link: InterconnectLinkEntity,
    a: InterconnectMemberEntity,
    b: InterconnectMemberEntity,
    endpoints: ReadonlyMap<string, UnderlayEndpointInfo>,
    forced?: InterconnectLinkEntity['underlay'],
  ): void {
    const infoA = endpoints.get(a.id) ?? { kind: a.kind };
    const infoB = endpoints.get(b.id) ?? { kind: b.kind };
    const pins = { a: link.endpointPinA ?? null, b: link.endpointPinB ?? null };

    // Pinned endpoints override the underlay pin; stale pins (address gone) fall back to the automatic choice.
    if (isPinActive(infoA, pins.a) || isPinActive(infoB, pins.b)) {
      const pinned = chooseUnderlay(infoA, infoB, { pins });

      // Unreachable now (e.g. the other end left the private network): keep the current endpoints.
      if (!pinned) return;

      link.underlay = pinned.underlay;
      link.endpointA = pinned.endpointA;
      link.endpointB = pinned.endpointB;

      return;
    }

    const choice =
      forced === 'public'
        ? chooseUnderlay(infoA, infoB, { preferPrivate: false })
        : chooseUnderlay(infoA, infoB, { preferPrivate: true });

    if (!choice) return;

    if (forced === 'private' && choice.underlay !== 'private') return;

    link.underlay = choice.underlay;
    link.endpointA = choice.endpointA;
    link.endpointB = choice.endpointB;
  }

  /** Ports (WireGuard: own port per server end; VXLAN: one port free on both ends), VNI, GRE key. */
  private allocateTransportParameters(
    link: InterconnectLinkEntity,
    a: InterconnectMemberEntity,
    b: InterconnectMemberEntity,
    host: HostUsage,
  ): void {
    const range = interconnectPortRange();
    const transport: InterconnectTransport = link.transport;

    if (transport === 'wireguard') {
      link.portA =
        a.kind === 'external' ? a.listenPort : (keepPort(link.portA, host.portsA) ?? allocatePort(range, host.portsA));
      link.portB =
        b.kind === 'external' ? b.listenPort : (keepPort(link.portB, host.portsB) ?? allocatePort(range, host.portsB));
      link.vni = null;
      link.greKey = null;
    } else if (transport === 'vxlan') {
      const used = [...host.portsA, ...host.portsB];
      const port =
        link.portA !== null && link.portA === link.portB && !used.includes(link.portA)
          ? link.portA
          : allocatePort(range, used);

      link.portA = port;
      link.portB = port;
      link.vni = link.vni ?? allocateVni(link.id, host.vnis);
      link.greKey = null;
    } else {
      link.portA = null;
      link.portB = null;
      link.vni = null;
      link.greKey = link.greKey ?? allocateGreKey(link.id, host.greKeys);
    }
  }

  /** Interface names, ports, VNIs and GRE keys already used on the hosts of both ends (excluding `exceptLinkId`). */
  private async hostUsage(members: readonly InterconnectMemberEntity[], exceptLinkId?: string): Promise<HostUsage> {
    const usage: HostUsage = { interfaces: new Set(), portsA: [], portsB: [], vnis: new Set(), greKeys: new Set() };

    for (const [index, member] of members.entries()) {
      if (member.kind !== 'server' || !member.itemId) continue;

      const hostMemberIds = new Set((await this.membersRepository.findByItemId(member.itemId)).map((row) => row.id));
      const links = (await this.linksRepository.findByMemberIds([...hostMemberIds])).filter(
        (link) => link.id !== exceptLinkId,
      );
      const ports = index === 0 ? usage.portsA : usage.portsB;

      for (const link of links) {
        usage.interfaces.add(link.interfaceName);

        if (link.vni !== null) usage.vnis.add(link.vni);

        if (link.greKey !== null) usage.greKeys.add(link.greKey);

        if (hostMemberIds.has(link.memberAId) && link.portA !== null) ports.push(link.portA);

        if (hostMemberIds.has(link.memberBId) && link.portB !== null) ports.push(link.portB);
      }

      // Ports of other add-ons on the server (e.g. a VPN application that publishes 51820).
      const range = interconnectPortRange();

      for (const claim of await this.portClaimsService.listClaimsOfOthers(INTERCONNECT_MODULE_KEY, member.itemId)) {
        if (claim.protocol === 'tcp') continue;

        for (let port = Math.max(claim.from, range.start); port <= Math.min(claim.to, range.end); port++) {
          ports.push(port);
        }
      }
    }

    return usage;
  }
}

interface HostUsage {
  interfaces: Set<string>;
  /** Ports used on the host of the first / second member. */
  portsA: number[];
  portsB: number[];
  vnis: Set<number>;
  greKeys: Set<number>;
}

function keepPort(port: number | null, used: readonly number[]): number | null {
  return port !== null && !used.includes(port) ? port : null;
}

function transportParametersComplete(
  link: InterconnectLinkEntity,
  a: InterconnectMemberEntity,
  b: InterconnectMemberEntity,
): boolean {
  switch (link.transport) {
    case 'wireguard':
      return (a.kind === 'external' || link.portA !== null) && (b.kind === 'external' || link.portB !== null);
    case 'vxlan':
      return link.portA !== null && link.vni !== null;
    default:
      return link.greKey !== null;
  }
}

function linkSignature(link: InterconnectLinkEntity): string {
  return JSON.stringify([
    link.transport,
    link.underlay,
    link.endpointA,
    link.endpointB,
    link.portA,
    link.portB,
    link.vni,
    link.greKey,
  ]);
}

function itemIdsOf(
  links: readonly InterconnectLinkEntity[],
  members: ReadonlyMap<string, InterconnectMemberEntity>,
): string[] {
  return [
    ...new Set(
      links
        .flatMap((link) => [members.get(link.memberAId)?.itemId, members.get(link.memberBId)?.itemId])
        .filter((id): id is string => !!id),
    ),
  ];
}

function snapshotIpv4(snapshot: Record<string, unknown> | null | undefined): string | null {
  const value = snapshot?.['publicIp'];

  return typeof value === 'string' && isIP(value.trim()) === 4 ? value.trim() : null;
}

function privateUnderlays(summary: InterconnectSummaryEntity | undefined): UnderlayEndpointInfo['privateNetworks'] {
  return (summary?.privateNetworks ?? [])
    .filter((network) => !!network.address)
    .map((network) => ({
      address: network.address as string,
      cidr: network.cidr,
      interface: network.interface,
      providerMatch: network.providerMatch === true,
    }));
}
