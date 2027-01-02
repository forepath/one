import type {
  InterconnectLink,
  InterconnectMember,
  InterconnectNetworkDetail,
  InterconnectServiceOverview,
} from '../types/interconnect.types';

/** Members still on their way (the console polls until they settle). */
const TRANSIENT_MEMBER_STATUSES: ReadonlySet<InterconnectMember['status']> = new Set(['waiting', 'joining', 'leaving']);

export function linksPending(links: readonly InterconnectLink[]): boolean {
  return links.some((link) => link.status === 'pending');
}

export function membersSettling(members: readonly InterconnectMember[]): boolean {
  return members.some((member) => TRANSIENT_MEMBER_STATUSES.has(member.status) || member.syncStatus === 'pending');
}

/** Members waiting / joining / leaving, pending syncs or pending links: the detail reloads on its own. */
export function interconnectDetailNeedsPolling(detail: InterconnectNetworkDetail | null): boolean {
  return !!detail && (membersSettling(detail.members) || linksPending(detail.links));
}

/** Tooling installing, Network Manager not ready yet, memberships settling or links pending. */
export function interconnectServiceNeedsPolling(overview: InterconnectServiceOverview | null): boolean {
  return (
    !!overview &&
    (overview.toolingBusy ||
      overview.networkManagerReadiness === 'pending' ||
      membersSettling(overview.memberships.map((membership) => membership.member)) ||
      linksPending(overview.links))
  );
}
