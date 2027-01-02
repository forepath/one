import type { NetworkFirewallRule, NetworkInterface, NetworkManagerOverview } from '../types/network-manager.types';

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

export function isInterfaceUp(iface: Pick<NetworkInterface, 'state'>): boolean {
  return iface.state === 'UP' || iface.state === 'UNKNOWN';
}

/** Interfaces that can carry addresses, routes and NAT (not loopback). */
export function usableInterfaceNames(overview: Pick<NetworkManagerOverview, 'interfaces'> | null): string[] {
  return (overview?.interfaces ?? []).filter((iface) => !iface.loopback).map((iface) => iface.name);
}

/** Interfaces customer rules, routes and addresses can use: not loopback, not managed by another add-on. */
export function unownedInterfaceNames(overview: Pick<NetworkManagerOverview, 'interfaces'> | null): string[] {
  return (overview?.interfaces ?? []).filter((iface) => !iface.loopback && !iface.owner).map((iface) => iface.name);
}
