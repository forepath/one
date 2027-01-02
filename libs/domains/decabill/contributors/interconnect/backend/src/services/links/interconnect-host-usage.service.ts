import type { HostTunnel, HostTunnelSource } from '@decabill/network-manager-api';
import {
  PORT_CLAIMS,
  type PortClaim,
  type PortClaimSource,
  type PortClaimsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { INTERCONNECT_DISPLAY_NAME, INTERCONNECT_MODULE_KEY } from '../../constants/interconnect.constants';
import type { InterconnectLinkEntity } from '../../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../../entities/interconnect-member.entity';
import { InterconnectLinksRepository } from '../../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import type { InterconnectTransport } from '../../types/interconnect-model.types';
import type { HostUsage } from '../../types/interconnect-topology.types';
import { allocateGreKey, allocatePort, allocateVni } from '../../utils/interconnect-allocation.utils';
import { keepPort } from '../../utils/interconnect-links.utils';
import { interconnectPortRange } from '../../utils/interconnect-ranges.utils';

/** What links take on a server: names, ports, VNIs and GRE keys. */
@Injectable()
export class InterconnectHostUsageService implements PortClaimSource, HostTunnelSource {
  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    @Inject(PORT_CLAIMS) private readonly claims: PortClaimsApi,
  ) {}

  /** UDP ports of the links that end on a server (for other add-ons that publish ports there). */
  async listPortClaims(itemId: string): Promise<PortClaim[]> {
    const memberIds = new Set((await this.membersRepository.listByItemId(itemId)).map((member) => member.id));
    const links = await this.linksRepository.listByMemberIds([...memberIds]);
    const ports = links.flatMap((link) => [
      memberIds.has(link.memberAId) ? link.portA : null,
      memberIds.has(link.memberBId) ? link.portB : null,
    ]);

    return [...new Set(ports)]
      .filter((port): port is number => port !== null)
      .map((port) => ({ protocol: 'udp', from: port, to: port, label: INTERCONNECT_DISPLAY_NAME }));
  }

  /** Tunnels that end on a server (IDS / IPS of the Network add-on never blocks them). */
  async listTunnels(itemId: string): Promise<HostTunnel[]> {
    const memberIds = new Set((await this.membersRepository.listByItemId(itemId)).map((member) => member.id));
    const links = await this.linksRepository.listByMemberIds([...memberIds]);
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

  /** Ports (WireGuard: own port per server end; VXLAN: one port free on both ends), VNI, GRE key. */
  allocateTransportParameters(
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
  async collectUsage(members: readonly InterconnectMemberEntity[], exceptLinkId?: string): Promise<HostUsage> {
    const usage: HostUsage = { interfaces: new Set(), portsA: [], portsB: [], vnis: new Set(), greKeys: new Set() };

    for (const [index, member] of members.entries()) {
      if (member.kind !== 'server' || !member.itemId) continue;

      const hostMemberIds = new Set((await this.membersRepository.listByItemId(member.itemId)).map((row) => row.id));
      const links = (await this.linksRepository.listByMemberIds([...hostMemberIds])).filter(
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

      for (const claim of await this.claims.listClaimsOfOthers(INTERCONNECT_MODULE_KEY, member.itemId)) {
        if (claim.protocol === 'tcp') continue;

        for (let port = Math.max(claim.from, range.start); port <= Math.min(claim.to, range.end); port++) {
          ports.push(port);
        }
      }
    }

    return usage;
  }
}
