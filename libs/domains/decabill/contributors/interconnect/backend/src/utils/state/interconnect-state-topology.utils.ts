import type { DesiredLink, DesiredMember, DesiredNetwork } from '../../types/interconnect-desired-state.types';

export function hasDirectLinkToAll(
  memberId: string,
  network: DesiredNetwork,
  members: readonly DesiredMember[],
  links: readonly DesiredLink[],
): boolean {
  const peers = new Set(
    links
      .filter((link) => link.peeringId === null && link.networkId === network.id)
      .flatMap((link) =>
        link.memberAId === memberId ? [link.memberBId] : link.memberBId === memberId ? [link.memberAId] : [],
      ),
  );

  return members
    .filter((member) => member.networkId === network.id && member.id !== memberId && member.status !== 'leaving')
    .every((member) => peers.has(member.id));
}

/**
 * The server an external device sends to and accepts forwarded traffic from. WireGuard allows a source address for one
 * peer only, so with several hubs / gateways exactly one carries the network ranges: the first linked transit server,
 * else the first linked one. Used by the device configuration and by the routes of the servers, so both always agree.
 */
export function externalPrimaryServerId(
  deviceId: string,
  members: readonly DesiredMember[],
  links: readonly DesiredLink[],
): string | null {
  const device = members.find((member) => member.id === deviceId);

  if (!device) return null;

  const transitIds = transitMemberIds(device.networkId, members);
  const servers = links
    .filter((link) => link.peeringId === null && (link.memberAId === deviceId || link.memberBId === deviceId))
    .map((link) => members.find((m) => m.id === (link.memberAId === deviceId ? link.memberBId : link.memberAId)))
    .filter((member): member is DesiredMember => !!member?.publicKey && member.status !== 'leaving');

  return (servers.find((server) => transitIds.has(server.id)) ?? servers[0])?.id ?? null;
}

/**
 * Members other members route through when they have no direct link: the hubs, or the gateways when the network has
 * no hub (external members only link to hubs and gateways).
 */
export function transitMemberIds(networkId: string, members: readonly DesiredMember[]): Set<string> {
  const servers = members.filter(
    (member) => member.networkId === networkId && member.kind === 'server' && member.status !== 'leaving',
  );
  const hubs = servers.filter((member) => member.role === 'hub');

  return new Set((hubs.length > 0 ? hubs : servers.filter((member) => member.role === 'gateway')).map((m) => m.id));
}

export function hasDirectLink(localId: string, memberId: string, links: readonly DesiredLink[]): boolean {
  return links.some(
    (link) =>
      (link.memberAId === localId && link.memberBId === memberId) ||
      (link.memberBId === localId && link.memberAId === memberId),
  );
}
