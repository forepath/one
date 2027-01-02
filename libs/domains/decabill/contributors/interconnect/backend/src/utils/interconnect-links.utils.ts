import { isIP } from 'node:net';

import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectSummaryEntity } from '../entities/interconnect-summary.entity';
import type { UnderlayEndpointInfo } from '../types/interconnect-topology.types';

export function keepPort(port: number | null, used: readonly number[]): number | null {
  return port !== null && !used.includes(port) ? port : null;
}

export function transportParametersComplete(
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

export function linkSignature(link: InterconnectLinkEntity): string {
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

export function itemIdsOf(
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

export function snapshotIpv4(snapshot: Record<string, unknown> | null | undefined): string | null {
  const value = snapshot?.['publicIp'];

  return typeof value === 'string' && isIP(value.trim()) === 4 ? value.trim() : null;
}

export function privateUnderlays(
  summary: InterconnectSummaryEntity | undefined,
): UnderlayEndpointInfo['privateNetworks'] {
  return (summary?.privateNetworks ?? [])
    .filter((network) => !!network.address)
    .map((network) => ({
      address: network.address as string,
      cidr: network.cidr,
      interface: network.interface,
      providerMatch: network.providerMatch === true,
    }));
}
