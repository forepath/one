import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import type {
  NetworkChangeStatus,
  NetworkInterface,
  NetworkListeningPort,
  NetworkManagerOverview,
  NetworkManagerViewRef,
  NetworkManagerViewType,
} from '../network-manager.types';

export type NetworkGroupType = 'firewall' | 'interfaces' | 'routes' | 'forwarding' | 'history';

export interface NetworkRow {
  ref: NetworkManagerViewRef;
  title: string;
  meta: string | null;
  /** Short label chip at the end of the row (e.g. Primary). */
  aside: string | null;
  /** Counter chip at the end of the row. */
  count: number | null;
  state: { label: string; tone: FpcBadgeTone } | null;
}

export interface NetworkGroup {
  type: NetworkGroupType;
  title: string;
  rows: NetworkRow[];
  /** Rows before the search. */
  total: number;
}

export interface NetworkListLabels {
  groups: Record<NetworkGroupType, string>;
  views: Record<Exclude<NetworkManagerViewType, 'interface'>, string>;
  active: string;
  inactive: string;
  noFirewall: string;
  primary: string;
  up: string;
  down: string;
  forwardingOn: string;
  forwardingOff: string;
  pendingRollback: string;
}

const GROUP_ORDER: NetworkGroupType[] = ['firewall', 'interfaces', 'routes', 'forwarding', 'history'];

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
        aside: null,
        count: overview.firewall.rules.length,
        state: overview.firewall.active
          ? { label: labels.active, tone: 'success' }
          : { label: labels.inactive, tone: 'warning' },
      },
      {
        ref: { type: 'ports' },
        title: labels.views.ports,
        meta: null,
        aside: null,
        count: overview.listeningPorts.filter((port) => port.public).length,
        state: null,
      },
    ],
    interfaces: sortInterfaces(overview.interfaces).map((iface) => ({
      ref: { type: 'interface', id: iface.name },
      title: iface.name,
      meta:
        iface.addresses
          .filter((address) => address.scope !== 'link')
          .map((address) => `${address.address}/${address.prefixLength}`)
          .slice(0, 2)
          .join(', ') || null,
      aside: iface.primary ? labels.primary : null,
      count: null,
      state: iface.loopback
        ? null
        : isInterfaceUp(iface)
          ? { label: labels.up, tone: 'success' }
          : { label: labels.down, tone: 'neutral' },
    })),
    routes: [
      {
        ref: { type: 'routes' },
        title: labels.views.routes,
        meta: null,
        aside: null,
        count: overview.routes.length,
        state: null,
      },
      {
        ref: { type: 'policy' },
        title: labels.views.policy,
        meta: null,
        aside: null,
        count: overview.policyRules.length,
        state: null,
      },
    ],
    forwarding: [
      {
        ref: { type: 'forwarding' },
        title: labels.views.forwarding,
        meta: overview.forwarding.ipv4 || overview.forwarding.ipv6 ? labels.forwardingOn : labels.forwardingOff,
        aside: null,
        count: overview.masquerades.length > 0 ? overview.masquerades.length : null,
        state: null,
      },
    ],
    history: [
      {
        ref: { type: 'history' },
        title: labels.views.history,
        meta: null,
        aside: null,
        count: overview.changes.length,
        state: overview.changes.some((change) => change.status === 'rollback_pending')
          ? { label: labels.pendingRollback, tone: 'warning' }
          : null,
      },
    ],
  };
  const needle = query.trim().toLowerCase();

  return GROUP_ORDER.map((type) => {
    const all = byGroup[type];
    const rows = needle
      ? all.filter((row) => [row.title, row.meta, row.aside].some((value) => value?.toLowerCase().includes(needle)))
      : all;

    return { type, title: labels.groups[type], rows, total: all.length };
  }).filter((group) => group.rows.length > 0);
}

/** Primary interface first, then by name, loopback last. */
export function sortInterfaces(interfaces: readonly NetworkInterface[]): NetworkInterface[] {
  return [...interfaces].sort((a, b) => {
    if (a.loopback !== b.loopback) return a.loopback ? 1 : -1;

    if (a.primary !== b.primary) return a.primary ? -1 : 1;

    return a.name.localeCompare(b.name);
  });
}

export function isInterfaceUp(iface: Pick<NetworkInterface, 'state'>): boolean {
  return iface.state === 'UP' || iface.state === 'UNKNOWN';
}

export function sameView(a: NetworkManagerViewRef | null, b: NetworkManagerViewRef | null): boolean {
  return !!a && !!b && a.type === b.type && (a.id ?? null) === (b.id ?? null);
}

export interface EnablePortOption {
  port: number;
  protocol: 'tcp' | 'udp';
  process: string | null;
  /** SSH / node agent: always allowed, cannot be deselected. */
  locked: boolean;
  checked: boolean;
}

/** Ports offered by "Enable firewall": protected ports (locked) plus every port listening on a public address. */
export function buildEnablePortOptions(
  overview: Pick<NetworkManagerOverview, 'protectedPorts' | 'listeningPorts'>,
): EnablePortOption[] {
  const options = new Map<string, EnablePortOption>();

  for (const port of overview.protectedPorts) {
    options.set(`tcp/${port}`, { port, protocol: 'tcp', process: null, locked: true, checked: true });
  }

  for (const listening of overview.listeningPorts.filter((candidate: NetworkListeningPort) => candidate.public)) {
    const key = `${listening.protocol}/${listening.port}`;
    const existing = options.get(key);

    if (existing) {
      existing.process ??= listening.process;
      continue;
    }

    options.set(key, {
      port: listening.port,
      protocol: listening.protocol,
      process: listening.process,
      locked: false,
      checked: true,
    });
  }

  return [...options.values()].sort((a, b) => a.port - b.port || a.protocol.localeCompare(b.protocol));
}

export function changeStatusTone(status: NetworkChangeStatus): FpcBadgeTone {
  switch (status) {
    case 'applied':
      return 'success';
    case 'rollback_pending':
    case 'pending':
      return 'warning';
    case 'rolled_back':
    case 'failed':
      return 'danger';
  }
}

/** `1.5 MB` style sizes (binary, 1 decimal). */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '-';

  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }

  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** Address input: a bare address or CIDR (the API validates strictly; this only guards the submit button). */
export function looksLikeAddress(value: string): boolean {
  return /^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(value.trim()) && /[.:]/.test(value);
}

/** Port input: `80`, `8000-8100` or empty. */
export function looksLikePort(value: string): boolean {
  const trimmed = value.trim();

  if (!trimmed) return true;

  const match = /^(\d{1,5})(?:\s*[-:]\s*(\d{1,5}))?$/.exec(trimmed);

  if (!match) return false;

  const from = Number(match[1]);
  const to = Number(match[2] ?? match[1]);

  return from >= 1 && to <= 65535 && from <= to;
}
