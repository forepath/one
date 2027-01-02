import type { DesiredMember, DesiredNetwork } from '../../types/interconnect-desired-state.types';
import type { HostAddress } from '../../types/interconnect-host-state.types';
import type { InterconnectWarning } from '../../types/interconnect-warnings.types';
import { interconnectWarning } from '../interconnect-warnings.utils';
import { cidrContains, cidrRange } from '../validation/interconnect-cidr.utils';

export function memberAddresses(member: DesiredMember): string[] {
  return [`${member.ipv4Address}/32`, ...(member.ipv6Address ? [`${member.ipv6Address}/128`] : [])];
}

export function networkCidrs(network: DesiredNetwork): string[] {
  return [network.ipv4Cidr, ...(network.ipv6Cidr ? [network.ipv6Cidr] : [])];
}

/** Removes duplicates and ranges contained in another range (nftables interval sets reject overlaps). */
export function collapseCidrs(cidrs: readonly string[]): string[] {
  const normalized = [...new Set(cidrs.map((cidr) => cidrRange(cidr)?.cidr).filter((cidr): cidr is string => !!cidr))];

  return normalized.filter(
    (cidr) => !normalized.some((other) => other !== cidr && cidrContains(other, cidr) && !cidrContains(cidr, other)),
  );
}

export function formatEndpoint(address: string | null, port: number | null): string | null {
  if (!address || port === null) return null;

  return address.includes(':') ? `[${address}]:${port}` : `${address}:${port}`;
}

/** AllowedIPs never cover the peer's underlay endpoint (traffic to it would loop into the tunnel). */
export function withoutEndpoint(
  allowed: readonly string[],
  endpoint: string | null,
  warnings: InterconnectWarning[],
  linkId: string,
): string[] {
  const collapsed = collapseCidrs(allowed);

  if (!endpoint || !cidrRange(endpoint)) return collapsed;

  return collapsed.filter((cidr) => {
    if (!cidrContains(cidr, endpoint)) return true;

    warnings.push(interconnectWarning('INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS', { linkId, cidr }));

    return false;
  });
}

export function dedupeAddresses(addresses: readonly HostAddress[]): HostAddress[] {
  const seen = new Set<string>();

  return addresses.filter((address) => {
    const key = `${address.interface} ${address.cidr}`;

    if (seen.has(key)) return false;

    seen.add(key);

    return true;
  });
}
