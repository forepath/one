import { INTERCONNECT_INTERFACE_PREFIX } from '../../constants/host/interconnect-host.constants';
import { cidrRange, cidrsOverlap } from '../validation/interconnect-cidr.utils';

/** Underlay prefixes of a host from its cached summary (public addresses, primary interface, private networks). */
export function hostUnderlayPrefixes(
  summary: {
    publicIpv4: string | null;
    publicIpv6: string | null;
    primaryNetworks?: readonly string[] | null;
    privateNetworks: readonly { cidr: string }[];
  } | null,
): string[] {
  if (!summary) return [];

  return [
    ...(summary.publicIpv4 ? [`${summary.publicIpv4}/32`] : []),
    ...(summary.publicIpv6 ? [`${summary.publicIpv6}/128`] : []),
    ...(summary.primaryNetworks ?? []),
    ...summary.privateNetworks.map((network) => network.cidr),
  ];
}

/**
 * Subnets a server announces without having a route to them outside the mesh (the default route does not count): the
 * other members would send traffic there and the server would drop it or return it to its uplink.
 */
export function unreachableSubnets<T extends { cidr: string }>(
  subnets: readonly T[],
  routes: readonly { destination: string; device: string | null }[],
): T[] {
  const reachable = routes
    .filter((route) => !route.device?.startsWith(INTERCONNECT_INTERFACE_PREFIX))
    .map((route) => cidrRange(route.destination))
    .filter((range) => !!range && range.prefixLength > 0)
    .map((range) => (range as { cidr: string }).cidr);

  return subnets.filter((subnet) => !reachable.some((cidr) => cidrsOverlap(cidr, subnet.cidr)));
}
