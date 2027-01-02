import { INTERCONNECT_WIREGUARD_KEEPALIVE_SECONDS } from '../../constants/interconnect-ranges.constants';
import type {
  DesiredLink,
  DesiredMember,
  DesiredNetwork,
  DesiredSubnet,
} from '../../types/interconnect-desired-state.types';
import type { ExternalPeerConfig } from '../../types/interconnect-host-state.types';
import type { InterconnectWarning } from '../../types/interconnect-warnings.types';
import { linkMtu } from '../interconnect-link-parameters.utils';
import { interconnectWarning } from '../interconnect-warnings.utils';
import { cidrContains } from '../validation/interconnect-cidr.utils';

import { formatEndpoint, memberAddresses, networkCidrs, withoutEndpoint } from './interconnect-state-addresses.utils';
import { externalPrimaryServerId } from './interconnect-state-topology.utils';

/**
 * Configuration parts of an external member (wg-quick, assembled in the browser with the private key inserted
 * client-side). One interface with one peer per hub / gateway: AllowedIPs must not repeat between peers, so the
 * network ranges and the announced subnets go to one peer ({@link externalPrimaryServerId}); the others carry their own
 * addresses and the subnets they announce themselves. Subnets behind the device itself never go into the tunnel.
 */
export function computeExternalPeerConfig(input: {
  memberId: string;
  networks: readonly DesiredNetwork[];
  members: readonly DesiredMember[];
  links: readonly DesiredLink[];
  subnets: readonly DesiredSubnet[];
}): ExternalPeerConfig | null {
  const member = input.members.find((entry) => entry.id === input.memberId && entry.kind === 'external');
  const network = member ? input.networks.find((entry) => entry.id === member.networkId) : undefined;

  if (!member || !network) return null;

  const warnings: InterconnectWarning[] = [];
  const peers: ExternalPeerConfig['peers'] = [];
  const primaryId = externalPrimaryServerId(member.id, input.members, input.links);
  const networkSubnets = input.subnets.filter((subnet) => subnet.networkId === network.id);
  const ownSubnets = networkSubnets.filter((subnet) => subnet.memberId === member.id);
  const linkedServerIds = new Set(
    input.links
      .filter((link) => link.peeringId === null && (link.memberAId === member.id || link.memberBId === member.id))
      .map((link) => (link.memberAId === member.id ? link.memberBId : link.memberAId))
      .filter((id) => input.members.some((entry) => entry.id === id && entry.publicKey && entry.status !== 'leaving')),
  );
  // Each subnet through one peer: the first linked server announcing it, else the primary one.
  const subnetPeers = new Map<string, string | null>();

  for (const subnet of networkSubnets) {
    if (ownSubnets.some((own) => cidrContains(own.cidr, subnet.cidr))) continue;

    if (linkedServerIds.has(subnet.memberId)) {
      if (!subnetPeers.get(subnet.cidr)) subnetPeers.set(subnet.cidr, subnet.memberId);
    } else if (!subnetPeers.has(subnet.cidr)) {
      subnetPeers.set(subnet.cidr, null);
    }
  }

  for (const link of input.links.filter(
    (entry) => entry.peeringId === null && (entry.memberAId === member.id || entry.memberBId === member.id),
  )) {
    const isA = link.memberAId === member.id;
    const server = input.members.find((entry) => entry.id === (isA ? link.memberBId : link.memberAId));

    if (!server || server.status === 'leaving') continue;

    if (!server.publicKey) {
      warnings.push(interconnectWarning('INTERCONNECT_SERVER_KEY_UNKNOWN', { linkId: link.id }));
      continue;
    }

    const endpointAddress = isA ? link.endpointB : link.endpointA;
    const endpointPort = isA ? link.portB : link.portA;
    const allowed = [
      ...memberAddresses(server),
      ...(server.id === primaryId ? networkCidrs(network) : []),
      ...[...subnetPeers].filter(([, peerId]) => (peerId ?? primaryId) === server.id).map(([cidr]) => cidr),
    ];

    peers.push({
      memberId: server.id,
      linkId: link.id,
      publicKey: server.publicKey,
      endpoint: formatEndpoint(endpointAddress, endpointPort),
      allowedIps: withoutEndpoint(allowed, endpointAddress, warnings, link.id),
      pskEnabled: link.pskEnabled,
      keepalive: INTERCONNECT_WIREGUARD_KEEPALIVE_SECONDS,
    });
  }

  return {
    addresses: memberAddresses(member),
    mtu: linkMtu('wireguard', { networkMtu: network.mtu }),
    peers,
    warnings,
  };
}
