import type { FpcBadgeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

import type {
  NetworkBond,
  NetworkBondMode,
  NetworkChangeStatus,
  NetworkFirewallRule,
  NetworkInterface,
  NetworkListeningPort,
  NetworkManagerOverview,
  NetworkManagerViewRef,
  NetworkManagerViewType,
} from '../network-manager.types';
import type { NetworkIpsMode, NetworkIpsStatus } from '../network-presets.types';

export type NetworkGroupType = 'firewall' | 'ips' | 'interfaces' | 'routes' | 'forwarding' | 'history';

export interface NetworkRow {
  ref: NetworkManagerViewRef;
  title: string;
  meta: string | null;
  /** What marks the entry (primary, owner), shown as an icon with the label as its tooltip. */
  marker: { label: string; icon: string } | null;
  /** Counter at the end of the row. */
  count: number | null;
  /** Icon-only badge at the end of the row. */
  state: FpcTableState | null;
}

export interface NetworkGroup {
  type: NetworkGroupType;
  title: string;
  rows: NetworkRow[];
}

export interface NetworkListLabels {
  groups: Record<NetworkGroupType, string>;
  views: Record<Exclude<NetworkManagerViewType, 'interface'>, string>;
  /** Marker of bonds and VLANs created through Decabill. */
  decabill: string;
  active: string;
  inactive: string;
  noFirewall: string;
  primary: string;
  up: string;
  down: string;
  forwardingOn: string;
  forwardingOff: string;
  ipsModes: Record<NetworkIpsMode, string>;
  ipsStatuses: Record<NetworkIpsStatus, FpcTableState>;
  pendingRollback: string;
}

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

/** Interfaces of a rule for the table: `eth1`, `dic-* > dic-*` (forward), or the "any" label. */
export function formatRuleInterfaces(
  rule: Pick<NetworkFirewallRule, 'chain' | 'inInterface' | 'outInterface'>,
  anyLabel: string,
): string {
  if (rule.chain === 'forward') {
    return `${rule.inInterface ?? anyLabel} > ${rule.outInterface ?? anyLabel}`;
  }

  return rule.inInterface ?? anyLabel;
}

/** Bond modes with a preferred member, a transmit hash policy and an LACP rate (mode-dependent fields). */
export const BOND_PRIMARY_MODES: readonly NetworkBondMode[] = ['active-backup', 'balance-tlb', 'balance-alb'];
export const BOND_HASH_MODES: readonly NetworkBondMode[] = ['balance-xor', '802.3ad', 'balance-tlb'];

export function bondModeFields(mode: NetworkBondMode): {
  primary: boolean;
  lacpRate: boolean;
  xmitHashPolicy: boolean;
} {
  return {
    primary: BOND_PRIMARY_MODES.includes(mode),
    lacpRate: mode === '802.3ad',
    xmitHashPolicy: BOND_HASH_MODES.includes(mode),
  };
}

/** Kinds that can join a bond / carry VLANs (the API checks again). */
const BOND_MEMBER_KINDS = ['physical', 'dummy'];
const VLAN_PARENT_KINDS = [
  'physical',
  'bond',
  'bridge',
  'dummy',
  'veth',
  'macvlan',
  'vxlan',
  'gretap',
  'ip6gretap',
  'tap',
];

function kindOf(iface: Pick<NetworkInterface, 'kind' | 'loopback'>): string {
  return iface.kind ?? (iface.loopback ? 'loopback' : 'physical');
}

/**
 * Interfaces a bond can use: physical or dummy, not the primary interface, not managed by another add-on, not a member
 * of another bond, without VLANs. Members of the bond being edited stay selectable.
 */
export function bondMemberCandidates(
  overview: Pick<NetworkManagerOverview, 'interfaces' | 'bonds' | 'vlans'>,
  editing: Pick<NetworkBond, 'name' | 'members'> | null,
): NetworkInterface[] {
  const taken = new Set(
    (overview.bonds ?? []).filter((bond) => bond.name !== editing?.name).flatMap((bond) => bond.members),
  );
  const tagged = new Set((overview.vlans ?? []).map((vlan) => vlan.parent));

  return overview.interfaces.filter(
    (iface) =>
      editing?.members.includes(iface.name) ||
      (BOND_MEMBER_KINDS.includes(kindOf(iface)) &&
        !iface.primary &&
        !iface.owner &&
        !iface.master &&
        !taken.has(iface.name) &&
        !tagged.has(iface.name)),
  );
}

/** Interfaces a VLAN can be tagged on: Ethernet-type (incl. Layer-2 tunnels of other add-ons), no bond members. */
export function vlanParentCandidates(
  overview: Pick<NetworkManagerOverview, 'interfaces' | 'bonds'>,
): NetworkInterface[] {
  const bonds = new Set((overview.bonds ?? []).map((bond) => bond.name));

  return overview.interfaces.filter(
    (iface) => VLAN_PARENT_KINDS.includes(kindOf(iface)) && !(iface.master && bonds.has(iface.master)),
  );
}

/** Default VLAN name (`<parent>.<id>`), null when it would exceed the 15 characters of an interface name. */
export function defaultVlanName(parent: string, vlanId: number | null): string | null {
  if (!parent || vlanId === null) return null;

  const name = `${parent}.${vlanId}`;

  return name.length <= 15 ? name : null;
}

/** Bond names accepted by the API (`bond1`). */
export function looksLikeBondName(value: string): boolean {
  return /^[a-z][a-z0-9_-]{0,14}$/.test(value.trim());
}

/** VLAN names accepted by the API. */
export function looksLikeVlanName(value: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$/.test(value.trim());
}

/** Optional integer field (`''` = not set); null when invalid. */
export function parseOptionalInt(
  value: string | number | null | undefined,
  min: number,
  max: number,
): number | null | undefined {
  if (value === null || value === undefined || String(value).trim() === '') return undefined;

  const text = String(value).trim();

  if (!/^\d{1,6}$/.test(text)) return null;

  const number = Number(text);

  return number >= min && number <= max ? number : null;
}
