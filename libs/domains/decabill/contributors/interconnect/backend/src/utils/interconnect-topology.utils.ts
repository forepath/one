import type { DesiredLinkPair, TopologyMember } from '../types/interconnect-topology.types';

export function linkPairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function pair(a: string, b: string): DesiredLinkPair {
  return a < b ? { memberAId: a, memberBId: b } : { memberAId: b, memberBId: a };
}

/** Members that take part in the topology (leaving members are being removed). */
function participants(members: readonly TopologyMember[]): TopologyMember[] {
  return members.filter((member) => member.status !== 'leaving');
}

/**
 * Links a network should have:
 * - without hubs: full mesh of the servers (gateways included),
 * - with at least one hub: hubs and gateways mesh with each other, spokes (role `member`) link to every hub,
 * - external members link to every hub and gateway (none: no links, see {@link externalMembersWithoutTransit}).
 * Sorted by pair key (deterministic).
 */
export function computeDesiredLinks(members: readonly TopologyMember[]): DesiredLinkPair[] {
  const active = participants(members);
  const servers = active.filter((member) => member.kind === 'server');
  const externals = active.filter((member) => member.kind === 'external');
  const hubs = servers.filter((member) => member.role === 'hub');
  const transit = servers.filter((member) => member.role === 'hub' || member.role === 'gateway');
  const pairs = new Map<string, DesiredLinkPair>();
  const add = (a: string, b: string): void => {
    if (a !== b) pairs.set(linkPairKey(a, b), pair(a, b));
  };

  if (hubs.length === 0) {
    for (let i = 0; i < servers.length; i++) {
      for (let j = i + 1; j < servers.length; j++) add(servers[i].id, servers[j].id);
    }
  } else {
    for (let i = 0; i < transit.length; i++) {
      for (let j = i + 1; j < transit.length; j++) add(transit[i].id, transit[j].id);
    }

    for (const spoke of servers.filter((member) => member.role === 'member')) {
      for (const hub of hubs) add(spoke.id, hub.id);
    }
  }

  for (const external of externals) {
    for (const server of transit) add(external.id, server.id);
  }

  return [...pairs.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, value]) => value);
}

/** External members need at least one hub or gateway server to connect to. */
export function externalMembersWithoutTransit(members: readonly TopologyMember[]): boolean {
  const active = participants(members);

  return (
    active.some((member) => member.kind === 'external') &&
    !active.some((member) => member.kind === 'server' && (member.role === 'hub' || member.role === 'gateway'))
  );
}

/** Links of `desired` that do not exist yet and existing links that are no longer wanted. */
export function diffLinks<T extends DesiredLinkPair>(
  existing: readonly T[],
  desired: readonly DesiredLinkPair[],
): { create: DesiredLinkPair[]; remove: T[]; keep: T[] } {
  const wanted = new Set(desired.map((link) => linkPairKey(link.memberAId, link.memberBId)));
  const present = new Set(existing.map((link) => linkPairKey(link.memberAId, link.memberBId)));

  return {
    create: desired.filter((link) => !present.has(linkPairKey(link.memberAId, link.memberBId))),
    remove: existing.filter((link) => !wanted.has(linkPairKey(link.memberAId, link.memberBId))),
    keep: existing.filter((link) => wanted.has(linkPairKey(link.memberAId, link.memberBId))),
  };
}
