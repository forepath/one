import type { NetworkAddressSpec, NetworkRouteSpec } from '../types/network-entries.types';

export function addressDeleteCommand(address: NetworkAddressSpec): string {
  return `ip addr del ${address.address} dev ${address.interface} 2> /dev/null || true`;
}

export function routeDeleteCommand(route: NetworkRouteSpec): string {
  const parts = ['ip', 'route', 'del', route.destination];

  if (route.gateway) parts.push('via', route.gateway);

  if (route.interface) parts.push('dev', route.interface);

  if (route.metric !== null) parts.push('metric', String(route.metric));

  return `${parts.join(' ')} 2> /dev/null || true`;
}

export function forwardingCommand(family: 'ipv4' | 'ipv6', enabled: boolean): string {
  return family === 'ipv4'
    ? `sysctl -qw net.ipv4.ip_forward=${enabled ? 1 : 0}`
    : `sysctl -qw net.ipv6.conf.all.forwarding=${enabled ? 1 : 0}`;
}

export function linkStateCommand(iface: string, state: 'up' | 'down'): string {
  return `ip link set dev ${iface} ${state}`;
}
