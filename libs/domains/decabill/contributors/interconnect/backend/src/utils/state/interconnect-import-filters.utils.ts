import type { DesiredMember, DesiredSubnet, HostDesiredStateInput } from '../../types/interconnect-desired-state.types';
import type { InterconnectWarning } from '../../types/interconnect-warnings.types';
import { interconnectWarning } from '../interconnect-warnings.utils';
import { cidrRange, cidrsOverlap } from '../validation/interconnect-cidr.utils';

import { networkCidrs } from './interconnect-state-addresses.utils';

/**
 * Import filter of peering prefixes on one host: a prefix the other customer shares is dropped (warning
 * `INTERCONNECT_PEERING_PREFIX_REJECTED`) when it overlaps what this host must keep reaching outside the mesh or what
 * its own networks route: the host's underlay (public addresses, primary interface networks, detected private
 * networks), the local underlay endpoints of its links, the overlays of its own networks and the subnets announced in
 * them. Applies to AllowedIPs, routes, the peering policy and the prefixes redistributed into OSPF / BGP.
 */
export function peeringImportFilter(
  input: HostDesiredStateInput,
  localMembers: readonly DesiredMember[],
  warnings: InterconnectWarning[],
): (peeringId: string, prefixes: readonly string[]) => string[] {
  const localIds = new Set(localMembers.map((member) => member.id));
  const localNetworkIds = new Set(localMembers.map((member) => member.networkId));
  const protectedPrefixes = [
    ...(input.underlayPrefixes ?? []),
    ...input.links.flatMap((link) =>
      localIds.has(link.memberAId) ? [link.endpointA] : localIds.has(link.memberBId) ? [link.endpointB] : [],
    ),
    ...input.networks.filter((network) => localNetworkIds.has(network.id)).flatMap(networkCidrs),
    ...input.subnets.filter((subnet) => localNetworkIds.has(subnet.networkId)).map((subnet) => subnet.cidr),
  ].filter((cidr): cidr is string => !!cidr && !!cidrRange(cidr));
  const reported = new Set<string>();

  return (peeringId, prefixes) =>
    prefixes.filter((cidr) => {
      const conflict = protectedPrefixes.find((entry) => cidrsOverlap(entry, cidr));

      if (!conflict) return true;

      const key = `${peeringId} ${cidr}`;

      if (!reported.has(key)) {
        reported.add(key);
        warnings.push(interconnectWarning('INTERCONNECT_PEERING_PREFIX_REJECTED', { peeringId, cidr, conflict }));
      }

      return false;
    });
}

/**
 * Guard for subnets behind external devices on one host: a subnet that overlaps what this host must keep reaching
 * outside the mesh (its underlay and the endpoints of its links) is not routed there (warning
 * `INTERCONNECT_SUBNET_REJECTED`). The API refuses such subnets, but servers may join or get networks later.
 */
export function externalSubnetFilter(
  input: HostDesiredStateInput,
  localMembers: readonly DesiredMember[],
  membersById: ReadonlyMap<string, DesiredMember>,
  warnings: InterconnectWarning[],
): (subnet: DesiredSubnet) => boolean {
  const localIds = new Set(localMembers.map((member) => member.id));
  const protectedPrefixes = [
    ...(input.underlayPrefixes ?? []),
    ...input.links
      .filter((link) => localIds.has(link.memberAId) || localIds.has(link.memberBId))
      .flatMap((link) => [link.endpointA, link.endpointB]),
  ].filter((cidr): cidr is string => !!cidr && !!cidrRange(cidr));
  const reported = new Set<string>();

  return (subnet) => {
    if (membersById.get(subnet.memberId)?.kind !== 'external') return true;

    const conflict = protectedPrefixes.find((entry) => cidrsOverlap(entry, subnet.cidr));

    if (!conflict) return true;

    if (!reported.has(subnet.id)) {
      reported.add(subnet.id);
      warnings.push(
        interconnectWarning('INTERCONNECT_SUBNET_REJECTED', { subnetId: subnet.id, cidr: subnet.cidr, conflict }),
      );
    }

    return false;
  };
}
