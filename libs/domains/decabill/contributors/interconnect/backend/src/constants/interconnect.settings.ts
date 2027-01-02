import { isValidationError, parseCidr } from '@decabill/network-manager-api';
import { addonSettingsCategory, clampContributorJobIntervalMs } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { INTERCONNECT_ASN_MAX, INTERCONNECT_ASN_MIN } from './interconnect-ranges.constants';

const DEFAULT_OVERLAY_POOL_V4 = '10.200.0.0/16';
/** Administrators find all settings under Administration → Settings → Add-ons → Interconnect. */
const PAGE = { category: addonSettingsCategory('interconnect'), group: 'Interconnect', scope: 'tenant' } as const;
/** Whole numbers stay inside the limits, everything else becomes the default. */
const bounded =
  (fallback: number, min: number, max: number) =>
  (raw: string | undefined): number => {
    const value = raw?.trim() ?? '';

    return /^-?\d+$/.test(value) ? Math.min(max, Math.max(min, Number.parseInt(value, 10))) : fallback;
  };
/** All switches are on by default. */
const isOn = (raw: string | undefined): boolean =>
  !['false', '0', 'no', 'off'].includes((raw ?? '').trim().toLowerCase());

/** An IPv4 network between /8 and /24. Anything else becomes the default. */
function overlayPool(raw: string | undefined): string {
  const parsed = parseCidr(raw?.trim() ?? '');

  if (isValidationError(parsed) || parsed.value.family !== 'ipv4') return DEFAULT_OVERLAY_POOL_V4;

  const { prefixLength, cidr } = parsed.value;

  return prefixLength < 8 || prefixLength > 24 ? DEFAULT_OVERLAY_POOL_V4 : cidr;
}

/**
 * The console translates the labels. The texts here are for the API and for other consoles. Limits that depend on two
 * settings are in `utils/interconnect-ranges.utils.ts`.
 */
export const INTERCONNECT_SETTINGS = defineSettings('interconnect', {
  maxNetworksPerCustomer: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER',
    type: 'integer',
    min: 0,
    max: 1000,
    default: '10',
    title: 'Networks per customer',
    description: 'Maximum number of interconnect networks a customer can create.',
    parse: (raw): number => bounded(10, 0, 1000)(raw),
  },
  maxMembersPerNetwork: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK',
    type: 'integer',
    min: 2,
    max: 250,
    default: '50',
    title: 'Members per network',
    description: 'Maximum number of members (servers and external devices) of one network.',
    parse: (raw): number => bounded(50, 2, 250)(raw),
  },
  maxExternalMembersPerNetwork: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK',
    type: 'integer',
    min: 0,
    max: 250,
    default: '20',
    title: 'External members per network',
    description: 'Maximum number of external devices (WireGuard clients) of one network.',
    parse: (raw): number => bounded(20, 0, 250)(raw),
  },
  maxLinksPerMember: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER',
    type: 'integer',
    min: 1,
    max: 500,
    default: '64',
    title: 'Links per member',
    description: 'Maximum number of mesh links of one server.',
    parse: (raw): number => bounded(64, 1, 500)(raw),
  },
  maxSubnetsPerMember: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER',
    type: 'integer',
    min: 0,
    max: 256,
    default: '16',
    title: 'Announced subnets per member',
    description: 'Maximum number of subnets one member announces into a network.',
    parse: (raw): number => bounded(16, 0, 256)(raw),
  },
  maxPeeringsPerNetwork: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK',
    type: 'integer',
    min: 0,
    max: 100,
    default: '8',
    title: 'Peerings per network',
    description: 'Maximum number of peerings with networks of other customers.',
    parse: (raw): number => bounded(8, 0, 100)(raw),
  },
  overlayPoolV4: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_OVERLAY_POOL_V4',
    type: 'string',
    maxLength: 18,
    pattern: '^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}/\\d{1,2}$',
    default: '10.200.0.0/16',
    title: 'IPv4 overlay pool',
    description: 'Network the IPv4 ranges of new networks are allocated from.',
    parse: (raw): string => overlayPool(raw),
  },
  networkPrefixLength: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH',
    type: 'integer',
    min: 16,
    max: 28,
    default: '24',
    title: 'Network prefix length',
    description: 'Size of the IPv4 range of a new network (prefix length).',
    parse: (raw): number => bounded(24, 16, 28)(raw),
  },
  ipv6UlaEnabled: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_IPV6_ULA',
    type: 'boolean',
    default: 'true',
    title: 'IPv6 overlay (ULA)',
    description: 'Give new networks an IPv6 /64 from a unique local /48 of the tenant.',
    parse: (raw): boolean => isOn(raw),
  },
  portRangeStart: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_PORT_RANGE_START',
    type: 'integer',
    min: 1024,
    max: 65535,
    default: '51820',
    title: 'Link ports: first port',
    description: 'First UDP port of WireGuard and VXLAN links on the servers.',
    parse: (raw): number => bounded(51820, 1024, 65535)(raw),
  },
  portRangeEnd: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_PORT_RANGE_END',
    type: 'integer',
    min: 1024,
    max: 65535,
    default: '52819',
    title: 'Link ports: last port',
    description: 'Last UDP port of WireGuard and VXLAN links on the servers.',
    parse: (raw): number => bounded(52819, 1024, 65535)(raw),
  },
  asnRangeStart: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_ASN_RANGE_START',
    type: 'integer',
    min: INTERCONNECT_ASN_MIN,
    max: INTERCONNECT_ASN_MAX,
    default: '4200000000',
    title: 'Private ASNs: first ASN',
    description: 'First private AS number given to networks with dynamic routing.',
    parse: (raw): number => bounded(4_200_000_000, INTERCONNECT_ASN_MIN, INTERCONNECT_ASN_MAX)(raw),
  },
  asnRangeEnd: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_ASN_RANGE_END',
    type: 'integer',
    min: INTERCONNECT_ASN_MIN,
    max: INTERCONNECT_ASN_MAX,
    default: '4200099999',
    title: 'Private ASNs: last ASN',
    description: 'Last private AS number given to networks with dynamic routing.',
    parse: (raw): number => bounded(4_200_099_999, INTERCONNECT_ASN_MIN, INTERCONNECT_ASN_MAX)(raw),
  },
  dynamicRoutingEnabled: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED',
    type: 'boolean',
    default: 'true',
    title: 'Dynamic routing',
    description: 'Allow networks with dynamic routing (FRR with OSPF, BGP and BFD).',
    parse: (raw): boolean => isOn(raw),
  },
  peeringEnabled: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_PEERING_ENABLED',
    type: 'boolean',
    default: 'true',
    title: 'Peering between customers',
    description: 'Allow customers to connect their networks with networks of other customers.',
    parse: (raw): boolean => isOn(raw),
  },
  peeringInvitationTtlHours: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS',
    type: 'integer',
    min: 1,
    max: 720,
    default: '72',
    title: 'Peering invitations: validity (hours)',
    description: 'How long a peering invitation can be accepted.',
    parse: (raw): number => bounded(72, 1, 720)(raw),
  },
  collectIntervalMs: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_COLLECT_INTERVAL',
    type: 'integer',
    min: 60000,
    default: '300000',
    restartRequired: true,
    title: 'Link state interval (ms)',
    description: 'How often link state and traffic are collected.',
    parse: (raw): number => clampContributorJobIntervalMs(bounded(300_000, 60000, Number.MAX_SAFE_INTEGER)(raw)),
  },
  collectConcurrency: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_COLLECT_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 16,
    default: '3',
    title: 'Link state concurrency',
    description: 'Parallel link state requests.',
    parse: (raw): number => bounded(3, 1, 16)(raw),
  },
  reconcileIntervalMs: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_RECONCILE_INTERVAL',
    type: 'integer',
    min: 60000,
    default: '300000',
    restartRequired: true,
    title: 'Reconcile interval (ms)',
    description: 'How often the servers are brought in line with their networks.',
    parse: (raw): number => clampContributorJobIntervalMs(bounded(300_000, 60000, Number.MAX_SAFE_INTEGER)(raw)),
  },
  handshakeStaleSeconds: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS',
    type: 'integer',
    min: 30,
    max: 86400,
    default: '180',
    title: 'Link down after (seconds)',
    description: 'A WireGuard link without a handshake for this long counts as down.',
    parse: (raw): number => bounded(180, 30, 86400)(raw),
  },
  changeRetentionDays: {
    ...PAGE,
    env: 'BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 3650,
    default: '90',
    title: 'Network change history: retention (days)',
    description: 'Interconnect changes older than this are deleted from the history.',
    parse: (raw): number => bounded(90, 1, 3650)(raw),
  },
});
