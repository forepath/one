import type { InterconnectLinkRow, InterconnectSubnetRow } from '../types/interconnect-views.types';
import type {
  InterconnectEndpointCandidate,
  InterconnectLink,
  InterconnectMember,
  InterconnectSubnet,
} from '../types/interconnect.types';

import { memberNames } from './interconnect-members.utils';

/**
 * "A and B" of a link, with the member names of the network (unknown ends show their id prefix, the hidden end of a
 * peering link "Other network").
 */
export function linkEnds(link: InterconnectLink, names: ReadonlyMap<string, string>): { a: string; b: string } {
  const end = (id: string | null): string =>
    id === null ? $localize`:@@interconnect-colRemoteNetwork:Other network` : (names.get(id) ?? id.slice(0, 8));

  return { a: end(link.memberAId), b: end(link.memberBId) };
}

export function buildLinkRows(
  links: readonly InterconnectLink[],
  members: readonly InterconnectMember[],
): InterconnectLinkRow[] {
  const names = memberNames(members);

  return links.map((link) => {
    const ends = linkEnds(link, names);

    return { ...link, endA: ends.a, endB: ends.b };
  });
}

/** A link end the viewer can pin an underlay endpoint for: a server of this network (not an external device). */
export function linkEndPinnable(
  link: Pick<InterconnectLink, 'memberAId' | 'memberBId'>,
  members: readonly InterconnectMember[],
  end: 'a' | 'b',
): boolean {
  const memberId = end === 'a' ? link.memberAId : link.memberBId;

  return !!memberId && members.some((member) => member.id === memberId && member.kind === 'server');
}

/** The link has a pinned underlay endpoint on at least one end. */
export function linkHasEndpointPin(link: Pick<InterconnectLink, 'endpointPinA' | 'endpointPinB'>): boolean {
  return !!link.endpointPinA || !!link.endpointPinB;
}

/**
 * Label of an endpoint candidate: `10.0.0.2 (enp7s0, private 10.0.0.0/16)` or `188.245.50.150 (public)`, with the
 * localized words for private / public.
 */
export function endpointCandidateLabel(
  candidate: InterconnectEndpointCandidate,
  words: { private: string; public: string },
): string {
  if (candidate.kind === 'public') return `${candidate.address} (${words.public})`;

  const network = [words.private, candidate.cidr].filter(Boolean).join(' ');

  return `${candidate.address} (${[candidate.interface, network].filter(Boolean).join(', ')})`;
}

export function buildSubnetRows(
  subnets: readonly InterconnectSubnet[],
  members: readonly InterconnectMember[],
): InterconnectSubnetRow[] {
  const names = memberNames(members);

  return subnets.map((subnet) => ({ ...subnet, memberName: names.get(subnet.memberId) ?? '-' }));
}
