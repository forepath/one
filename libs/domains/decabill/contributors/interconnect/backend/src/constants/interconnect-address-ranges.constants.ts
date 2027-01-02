import type { NetworkFamily } from '@decabill/network-manager-api';

/** Ranges that can never be an overlay, an announced subnet or a peering prefix. */
export const INTERCONNECT_RESERVED_RANGES: readonly { cidr: string; label: string }[] = [
  { cidr: '0.0.0.0/8', label: 'this network' },
  { cidr: '127.0.0.0/8', label: 'loopback' },
  { cidr: '169.254.0.0/16', label: 'link-local' },
  { cidr: '224.0.0.0/4', label: 'multicast' },
  { cidr: '240.0.0.0/4', label: 'reserved' },
  { cidr: '::/8', label: 'loopback / unspecified / IPv4-mapped' },
  { cidr: 'fe80::/10', label: 'link-local' },
  { cidr: 'ff00::/8', label: 'multicast' },
];

/** Shared address space (RFC 6598): fine as overlay unless a host uses it as underlay. */
export const INTERCONNECT_CGNAT_RANGE = '100.64.0.0/10';

/**
 * Private address space a peering prefix must lie in: RFC 1918, shared address space (RFC 6598) and IPv6 unique local
 * addresses. A peering partner can never route public ranges (or the other side's underlay) into a network.
 */
export const INTERCONNECT_PEERING_PRIVATE_RANGES: readonly string[] = [
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '100.64.0.0/10',
  'fc00::/7',
];

/** Shortest peering prefix per family (no /0 to /7 aggregates). */
export const INTERCONNECT_PEERING_MIN_PREFIX_LENGTH: Readonly<Record<NetworkFamily, number>> = {
  ipv4: 8,
  ipv6: 32,
};
