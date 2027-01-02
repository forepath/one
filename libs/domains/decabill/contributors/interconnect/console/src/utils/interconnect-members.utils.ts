import type { InterconnectMember, InterconnectNetworkDetail } from '../types/interconnect.types';

export function memberNames(members: readonly InterconnectMember[]): Map<string, string> {
  return new Map(members.map((member) => [member.id, member.name]));
}

/** Members that may announce subnets behind them: gateways and external devices (e.g. an office router). */
export function subnetMembers(members: readonly InterconnectMember[]): InterconnectMember[] {
  return [...gatewayMembers(members), ...members.filter((member) => member.kind === 'external')];
}

/** Server members that carry peerings and BGP neighbors (gateways). */
export function gatewayMembers(members: readonly InterconnectMember[]): InterconnectMember[] {
  return members.filter((member) => member.kind === 'server' && member.role === 'gateway');
}

/** External devices connect to hubs and gateways only: at least one server with such a role is needed. */
export function hasTransitMember(members: readonly InterconnectMember[]): boolean {
  return members.some((member) => member.kind === 'server' && (member.role === 'hub' || member.role === 'gateway'));
}

/** Links of a network that are up / all links. */
export function linksUpCount(detail: Pick<InterconnectNetworkDetail, 'links'>): { up: number; total: number } {
  return { up: detail.links.filter((link) => link.status === 'up').length, total: detail.links.length };
}
