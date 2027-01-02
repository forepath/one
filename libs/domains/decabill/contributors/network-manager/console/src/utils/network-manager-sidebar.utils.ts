import type { NetworkGroup, NetworkGroupType, NetworkListLabels, NetworkRow } from '../types/network-manager-tab.types';
import type { NetworkInterface, NetworkManagerOverview, NetworkManagerViewRef } from '../types/network-manager.types';

import { isInterfaceUp } from './network-format.utils';

const GROUP_ORDER: NetworkGroupType[] = ['firewall', 'ips', 'interfaces', 'routes', 'forwarding', 'history'];

/** Left list of the tab: grouped entries (sticky headers), filtered by one search across every group. */
export function buildNetworkGroups(
  overview: NetworkManagerOverview | null,
  query: string,
  labels: NetworkListLabels,
): NetworkGroup[] {
  if (!overview) return [];

  const byGroup: Record<NetworkGroupType, NetworkRow[]> = {
    firewall: [
      {
        ref: { type: 'firewall' },
        title: labels.views.firewall,
        meta: overview.firewall.active ?? labels.noFirewall,
        marker: null,
        count: overview.firewall.rules.length,
        state: overview.firewall.active
          ? { label: labels.active, tone: 'success', icon: 'shield-check' }
          : { label: labels.inactive, tone: 'warning', icon: 'shield-slash' },
      },
      {
        ref: { type: 'ports' },
        title: labels.views.ports,
        meta: null,
        marker: null,
        count: overview.listeningPorts.filter((port) => port.public).length,
        state: null,
      },
    ],
    ips: ipsRows(overview, labels),
    interfaces: [
      {
        ref: { type: 'links' },
        title: labels.views.links,
        meta: null,
        marker: null,
        count: (overview.bonds?.length ?? 0) + (overview.vlans?.length ?? 0),
        state: null,
      },
      ...sortInterfaces(overview.interfaces).map(
        (iface): NetworkRow => ({
          ref: { type: 'interface', id: iface.name },
          title: iface.name,
          meta:
            iface.addresses
              .filter((address) => address.scope !== 'link')
              .map((address) => `${address.address}/${address.prefixLength}`)
              .slice(0, 2)
              .join(', ') || null,
          marker: interfaceMarker(iface, labels),
          count: null,
          state: iface.loopback
            ? null
            : isInterfaceUp(iface)
              ? { label: labels.up, tone: 'success', icon: 'arrow-up' }
              : { label: labels.down, tone: 'neutral', icon: 'arrow-down' },
        }),
      ),
    ],
    routes: [
      {
        ref: { type: 'routes' },
        title: labels.views.routes,
        meta: null,
        marker: null,
        count: overview.routes.length,
        state: null,
      },
      {
        ref: { type: 'policy' },
        title: labels.views.policy,
        meta: null,
        marker: null,
        count: overview.policyRules.length,
        state: null,
      },
    ],
    forwarding: [
      {
        ref: { type: 'forwarding' },
        title: labels.views.forwarding,
        meta: overview.forwarding.ipv4 || overview.forwarding.ipv6 ? labels.forwardingOn : labels.forwardingOff,
        marker: null,
        count: overview.masquerades.length > 0 ? overview.masquerades.length : null,
        state: null,
      },
    ],
    history: [
      {
        ref: { type: 'history' },
        title: labels.views.history,
        meta: null,
        marker: null,
        count: overview.changes.length,
        state: overview.changes.some((change) => change.status === 'rollback_pending')
          ? { label: labels.pendingRollback, tone: 'warning', icon: 'hourglass-split' }
          : null,
      },
    ],
  };
  const needle = query.trim().toLowerCase();

  return GROUP_ORDER.map((type) => {
    const all = byGroup[type];
    const rows = needle
      ? all.filter((row) =>
          [row.title, row.meta, row.marker?.label].some((value) => value?.toLowerCase().includes(needle)),
        )
      : all;

    return { type, title: labels.groups[type], rows };
  }).filter((group) => group.rows.length > 0);
}

/** IDS / IPS: its state, and while it is on the blocked and the allowed addresses. */
function ipsRows(overview: NetworkManagerOverview, labels: NetworkListLabels): NetworkRow[] {
  const ips = overview.ips ?? { status: 'off', mode: 'detect' };
  const row = (type: 'ips' | 'ips-blocked' | 'ips-allowlist'): NetworkRow => ({
    ref: { type },
    title: labels.views[type],
    meta: null,
    marker: null,
    count: null,
    state: null,
  });

  return [
    {
      ...row('ips'),
      meta: ips.status === 'active' ? labels.ipsModes[ips.mode] : labels.ipsStatuses[ips.status].label,
      state: labels.ipsStatuses[ips.status],
    },
    ...(ips.status === 'active' ? [row('ips-blocked'), row('ips-allowlist')] : []),
  ];
}

/** Primary interface, managed by another add-on, or created through Decabill. */
function interfaceMarker(iface: NetworkInterface, labels: NetworkListLabels): NetworkRow['marker'] {
  if (iface.primary) return { label: labels.primary, icon: 'star' };

  if (iface.owner) return { label: iface.owner.label, icon: 'lock' };

  return iface.origin === 'decabill' ? { label: labels.decabill, icon: 'check2' } : null;
}

/** Primary interface first, then by name, loopback last. */
export function sortInterfaces(interfaces: readonly NetworkInterface[]): NetworkInterface[] {
  return [...interfaces].sort((a, b) => {
    if (a.loopback !== b.loopback) return a.loopback ? 1 : -1;

    if (a.primary !== b.primary) return a.primary ? -1 : 1;

    return a.name.localeCompare(b.name);
  });
}

export function sameView(a: NetworkManagerViewRef | null, b: NetworkManagerViewRef | null): boolean {
  return !!a && !!b && a.type === b.type && (a.id ?? null) === (b.id ?? null);
}
