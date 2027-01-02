import { INTERCONNECT_ADDRESS_ANNOUNCE_METRIC } from '../../constants/host/interconnect-desired-state.constants';
import type {
  DesiredMember,
  DesiredNetwork,
  HostDesiredStateInput,
} from '../../types/interconnect-desired-state.types';
import type { HostFrrState, HostLinkState } from '../../types/interconnect-host-state.types';
import type { InterconnectWarning } from '../../types/interconnect-warnings.types';
import { interconnectWarning } from '../interconnect-warnings.utils';
import { cidrRange } from '../validation/interconnect-cidr.utils';

import { networkCidrs } from './interconnect-state-addresses.utils';
import { externalPrimaryServerId, transitMemberIds } from './interconnect-state-topology.utils';

/** FRR input of the host's dynamic membership (one per host; further dynamic memberships are reported). */
export function computeFrrState(
  input: HostDesiredStateInput,
  localMembers: readonly DesiredMember[],
  links: readonly HostLinkState[],
  announcedIn: (networkId: string) => { memberId: string; cidr: string; metric: number }[],
  warnings: InterconnectWarning[],
): HostFrrState | null {
  const dynamicMembers = localMembers.filter(
    (member) => input.networks.find((network) => network.id === member.networkId)?.mode === 'dynamic',
  );

  if (dynamicMembers.length === 0) return null;

  if (dynamicMembers.length > 1) {
    warnings.push(interconnectWarning('INTERCONNECT_MULTIPLE_DYNAMIC_NETWORKS'));
  }

  const local = dynamicMembers[0];
  const network = input.networks.find((entry) => entry.id === local.networkId) as DesiredNetwork;
  const bgpNeighbors =
    local.role === 'gateway'
      ? (input.bgpPeers ?? [])
          .filter((peer) => peer.memberId === local.id)
          .map((peer) => ({
            id: peer.id,
            address: peer.peerAddress,
            asn: peer.peerAsn,
            bfd: peer.bfd,
            passwordSet: peer.passwordSet,
            description: peer.description,
          }))
      : [];
  // External devices this host announces for: exactly one server does (the one they accept forwarded traffic from).
  const devices = input.members.filter(
    (member) =>
      member.networkId === network.id &&
      member.kind === 'external' &&
      member.status !== 'leaving' &&
      !!member.publicKey &&
      externalPrimaryServerId(member.id, input.members, input.links) === local.id,
  );
  const linkedServers = transitMemberIds(network.id, input.members).has(local.id)
    ? input.members.filter(
        (member) =>
          member.networkId === network.id &&
          member.kind === 'server' &&
          links.some(
            (link) => link.peeringId === null && link.memberId === local.id && link.peerMemberId === member.id,
          ),
      )
    : [];

  return {
    networkId: network.id,
    routerId: local.ipv4Address,
    asn: network.asn,
    ospfArea: network.ospfArea,
    bfd: network.bfd,
    ospfInterfaces: links
      .filter((link) => link.networkId === network.id && link.peeringId === null && link.memberId === local.id)
      .map((link) => ({ interface: link.interfaceName, cost: link.underlay === 'private' ? 10 : 100 })),
    announced: collapseAnnounced([
      ...announcedIn(network.id).filter(
        (subnet) => subnet.memberId === local.id || devices.some((device) => device.id === subnet.memberId),
      ),
      // FRR neither advertises nor redistributes the /32 of an OSPF interface, so no server can announce its own address:
      // the transit servers do it for the members linked to them (else spokes and gateways behind a hub would not find
      // each other). Devices are announced like their subnets, by one server only.
      ...[...linkedServers, ...devices].map((member) => ({
        cidr: `${member.ipv4Address}/32`,
        metric: INTERCONNECT_ADDRESS_ANNOUNCE_METRIC,
      })),
    ]),
    overlays: networkCidrs(network),
    bgpNeighbors,
    rejectPrefixes: [
      ...new Set(
        ['0.0.0.0/0', '::/0', ...(input.underlayPrefixes ?? [])]
          .map((cidr) => cidrRange(cidr)?.cidr)
          .filter((cidr): cidr is string => !!cidr),
      ),
    ],
  };
}

export function collapseAnnounced(
  subnets: readonly { cidr: string; metric: number }[],
): { cidr: string; metric: number }[] {
  const byCidr = new Map<string, number>();

  for (const subnet of subnets) {
    const cidr = cidrRange(subnet.cidr)?.cidr;

    if (!cidr) continue;

    byCidr.set(cidr, Math.min(byCidr.get(cidr) ?? Number.MAX_SAFE_INTEGER, subnet.metric));
  }

  return [...byCidr.entries()].map(([cidr, metric]) => ({ cidr, metric }));
}
