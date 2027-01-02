import type { ProviderSettingDefinition } from '@forepath/decabill/backend/util-contributor-host';

import { isValidationError, parseCidr } from '../../network-manager/utils/network-manager-validation.utils';

import { INTERCONNECT_ASN_MAX, INTERCONNECT_ASN_MIN } from './interconnect.constants';

/**
 * Console settings of Interconnect (Administration → Settings → Add-ons → Interconnect). Labels are localized by the
 * Interconnect console module; `title` / `description` are the API fallbacks. Every reader clamps; invalid values fall
 * back to the default.
 */
export const INTERCONNECT_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER',
    type: 'integer',
    min: 0,
    max: 1000,
    defaultValue: '10',
    title: 'Networks per customer',
    description: 'Maximum number of interconnect networks a customer can create.',
  },
  {
    key: 'BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK',
    type: 'integer',
    min: 2,
    max: 250,
    defaultValue: '50',
    title: 'Members per network',
    description: 'Maximum number of members (servers and external devices) of one network.',
  },
  {
    key: 'BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK',
    type: 'integer',
    min: 0,
    max: 250,
    defaultValue: '20',
    title: 'External members per network',
    description: 'Maximum number of external devices (WireGuard clients) of one network.',
  },
  {
    key: 'BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER',
    type: 'integer',
    min: 1,
    max: 500,
    defaultValue: '64',
    title: 'Links per member',
    description: 'Maximum number of mesh links of one server.',
  },
  {
    key: 'BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER',
    type: 'integer',
    min: 0,
    max: 256,
    defaultValue: '16',
    title: 'Announced subnets per member',
    description: 'Maximum number of subnets one member announces into a network.',
  },
  {
    key: 'BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK',
    type: 'integer',
    min: 0,
    max: 100,
    defaultValue: '8',
    title: 'Peerings per network',
    description: 'Maximum number of peerings with networks of other customers.',
  },
  {
    key: 'BILLING_INTERCONNECT_OVERLAY_POOL_V4',
    type: 'string',
    maxLength: 18,
    pattern: '^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}/\\d{1,2}$',
    defaultValue: '10.200.0.0/16',
    title: 'IPv4 overlay pool',
    description: 'Network the IPv4 ranges of new networks are allocated from.',
  },
  {
    key: 'BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH',
    type: 'integer',
    min: 16,
    max: 28,
    defaultValue: '24',
    title: 'Network prefix length',
    description: 'Size of the IPv4 range of a new network (prefix length).',
  },
  {
    key: 'BILLING_INTERCONNECT_IPV6_ULA',
    type: 'boolean',
    defaultValue: 'true',
    title: 'IPv6 overlay (ULA)',
    description: 'Give new networks an IPv6 /64 from a unique local /48 of the tenant.',
  },
  {
    key: 'BILLING_INTERCONNECT_PORT_RANGE_START',
    type: 'integer',
    min: 1024,
    max: 65535,
    defaultValue: '51820',
    title: 'Link ports: first port',
    description: 'First UDP port of WireGuard and VXLAN links on the servers.',
  },
  {
    key: 'BILLING_INTERCONNECT_PORT_RANGE_END',
    type: 'integer',
    min: 1024,
    max: 65535,
    defaultValue: '52819',
    title: 'Link ports: last port',
    description: 'Last UDP port of WireGuard and VXLAN links on the servers.',
  },
  {
    key: 'BILLING_INTERCONNECT_ASN_RANGE_START',
    type: 'integer',
    min: INTERCONNECT_ASN_MIN,
    max: INTERCONNECT_ASN_MAX,
    defaultValue: '4200000000',
    title: 'Private ASNs: first ASN',
    description: 'First private AS number given to networks with dynamic routing.',
  },
  {
    key: 'BILLING_INTERCONNECT_ASN_RANGE_END',
    type: 'integer',
    min: INTERCONNECT_ASN_MIN,
    max: INTERCONNECT_ASN_MAX,
    defaultValue: '4200099999',
    title: 'Private ASNs: last ASN',
    description: 'Last private AS number given to networks with dynamic routing.',
  },
  {
    key: 'BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED',
    type: 'boolean',
    defaultValue: 'true',
    title: 'Dynamic routing',
    description: 'Allow networks with dynamic routing (FRR with OSPF, BGP and BFD).',
  },
  {
    key: 'BILLING_INTERCONNECT_PEERING_ENABLED',
    type: 'boolean',
    defaultValue: 'true',
    title: 'Peering between customers',
    description: 'Allow customers to connect their networks with networks of other customers.',
  },
  {
    key: 'BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS',
    type: 'integer',
    min: 1,
    max: 720,
    defaultValue: '72',
    title: 'Peering invitations: validity (hours)',
    description: 'How long a peering invitation can be accepted.',
  },
  {
    key: 'BILLING_INTERCONNECT_COLLECT_INTERVAL',
    type: 'integer',
    min: 60000,
    defaultValue: '300000',
    restartRequired: true,
    title: 'Link state interval (ms)',
    description: 'How often link state and traffic are collected.',
  },
  {
    key: 'BILLING_INTERCONNECT_COLLECT_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 16,
    defaultValue: '3',
    title: 'Link state concurrency',
    description: 'Parallel link state requests.',
  },
  {
    key: 'BILLING_INTERCONNECT_RECONCILE_INTERVAL',
    type: 'integer',
    min: 60000,
    defaultValue: '300000',
    restartRequired: true,
    title: 'Reconcile interval (ms)',
    description: 'How often the servers are brought in line with their networks.',
  },
  {
    key: 'BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS',
    type: 'integer',
    min: 30,
    max: 86400,
    defaultValue: '180',
    title: 'Link down after (seconds)',
    description: 'A WireGuard link without a handshake for this long counts as down.',
  },
  {
    key: 'BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 3650,
    defaultValue: '90',
    title: 'Network change history: retention (days)',
    description: 'Interconnect changes older than this are deleted from the history.',
  },
];

function readInt(env: NodeJS.ProcessEnv, key: string, fallback: number, min: number, max: number): number {
  const raw = env[key]?.trim() ?? '';

  if (!/^-?\d+$/.test(raw)) return fallback;

  const parsed = Number.parseInt(raw, 10);

  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function readBool(env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const value = (env[key] ?? '').trim().toLowerCase();

  if (value === '') return fallback;

  if (['true', '1', 'yes', 'on'].includes(value)) return true;

  if (['false', '0', 'no', 'off'].includes(value)) return false;

  return fallback;
}

const DEFAULT_OVERLAY_POOL_V4 = '10.200.0.0/16';
const DEFAULT_PORT_RANGE = { start: 51820, end: 52819 };
const DEFAULT_ASN_RANGE = { start: 4_200_000_000, end: 4_200_099_999 };

export function interconnectMaxNetworksPerCustomer(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER', 10, 0, 1000);
}

export function interconnectMaxMembersPerNetwork(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK', 50, 2, 250);
}

export function interconnectMaxExternalMembersPerNetwork(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK', 20, 0, 250);
}

export function interconnectMaxLinksPerMember(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER', 64, 1, 500);
}

export function interconnectMaxSubnetsPerMember(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER', 16, 0, 256);
}

export function interconnectMaxPeeringsPerNetwork(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK', 8, 0, 100);
}

/** IPv4 overlay pool (an IPv4 network between /8 and /24; anything else falls back to the default). */
export function interconnectOverlayPoolV4(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env['BILLING_INTERCONNECT_OVERLAY_POOL_V4']?.trim();

  if (!raw) return DEFAULT_OVERLAY_POOL_V4;

  const parsed = parseCidr(raw);

  if (isValidationError(parsed) || parsed.value.family !== 'ipv4') return DEFAULT_OVERLAY_POOL_V4;

  if (parsed.value.prefixLength < 8 || parsed.value.prefixLength > 24) return DEFAULT_OVERLAY_POOL_V4;

  return parsed.value.cidr;
}

/** Prefix length of new networks; never shorter than the pool itself. */
export function interconnectNetworkPrefixLength(env: NodeJS.ProcessEnv = process.env): number {
  const length = readInt(env, 'BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH', 24, 16, 28);
  const pool = Number.parseInt(interconnectOverlayPoolV4(env).split('/')[1], 10);

  return Math.max(length, pool);
}

export function interconnectIpv6UlaEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return readBool(env, 'BILLING_INTERCONNECT_IPV6_ULA', true);
}

/** UDP port range of links (a reversed range falls back to the default). */
export function interconnectPortRange(env: NodeJS.ProcessEnv = process.env): { start: number; end: number } {
  const start = readInt(env, 'BILLING_INTERCONNECT_PORT_RANGE_START', DEFAULT_PORT_RANGE.start, 1024, 65535);
  const end = readInt(env, 'BILLING_INTERCONNECT_PORT_RANGE_END', DEFAULT_PORT_RANGE.end, 1024, 65535);

  return start <= end ? { start, end } : { ...DEFAULT_PORT_RANGE };
}

/** Private ASN range of networks with dynamic routing (a reversed range falls back to the default). */
export function interconnectAsnRange(env: NodeJS.ProcessEnv = process.env): { start: number; end: number } {
  const start = readInt(
    env,
    'BILLING_INTERCONNECT_ASN_RANGE_START',
    DEFAULT_ASN_RANGE.start,
    INTERCONNECT_ASN_MIN,
    INTERCONNECT_ASN_MAX,
  );
  const end = readInt(
    env,
    'BILLING_INTERCONNECT_ASN_RANGE_END',
    DEFAULT_ASN_RANGE.end,
    INTERCONNECT_ASN_MIN,
    INTERCONNECT_ASN_MAX,
  );

  return start <= end ? { start, end } : { ...DEFAULT_ASN_RANGE };
}

export function interconnectDynamicRoutingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return readBool(env, 'BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED', true);
}

export function interconnectPeeringEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return readBool(env, 'BILLING_INTERCONNECT_PEERING_ENABLED', true);
}

export function interconnectPeeringInvitationTtlMs(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS', 72, 1, 720) * 3_600_000;
}

export function interconnectCollectIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_COLLECT_INTERVAL', 300_000, 60_000, Number.MAX_SAFE_INTEGER);
}

export function interconnectCollectConcurrency(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_COLLECT_CONCURRENCY', 3, 1, 16);
}

export function interconnectReconcileIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_RECONCILE_INTERVAL', 300_000, 60_000, Number.MAX_SAFE_INTEGER);
}

export function interconnectHandshakeStaleSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS', 180, 30, 86_400);
}

export function interconnectChangeRetentionMs(env: NodeJS.ProcessEnv = process.env): number {
  return readInt(env, 'BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS', 90, 1, 3650) * 86_400_000;
}
