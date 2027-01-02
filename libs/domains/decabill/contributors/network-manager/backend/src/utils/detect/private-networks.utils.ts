import { isIP } from 'node:net';

import {
  type BindableAddress,
  type DetectedInterface,
  type DetectedPrivateNetwork,
  type DetectedRoute,
  ipv6ToBytes,
} from '@decabill/network-manager-api';

/** RFC 1918, CGNAT (100.64.0.0/10) and IPv6 ULA (fc00::/7). */
const PRIVATE_RANGES = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', 'fc00::/7'];
/** Virtual interfaces that never carry a provider underlay (containers, bridges, tunnels, VPNs). */
const VIRTUAL_INTERFACE_PREFIXES = [
  'docker',
  'br-',
  'veth',
  'virbr',
  'lxcbr',
  'lxdbr',
  'cni',
  'flannel',
  'cali',
  'cilium',
  'kube',
  'podman',
  'tailscale',
  'zt',
  'wg',
  'tun',
  'tap',
  'vxlan',
  'dic-',
];

function addressBytes(address: string): number[] | null {
  if (isIP(address) === 4) return address.split('.').map((part) => Number.parseInt(part, 10));

  return isIP(address) === 6 ? ipv6ToBytes(address) : null;
}

/** `a.b.c.d/n` with the host bits cleared. */
export function networkOfAddress(address: string, prefixLength: number): string | null {
  const bytes = addressBytes(address);

  if (!bytes) return null;

  const masked = bytes.map((byte, index) => {
    const bits = Math.max(0, Math.min(8, prefixLength - index * 8));

    return bits === 0 ? 0 : byte & ((0xff << (8 - bits)) & 0xff);
  });

  if (bytes.length === 4) return `${masked.join('.')}/${prefixLength}`;

  const groups: string[] = [];

  for (let index = 0; index < 16; index += 2) groups.push(((masked[index] << 8) | masked[index + 1]).toString(16));

  return `${compressIpv6(groups)}/${prefixLength}`;
}

function compressIpv6(groups: string[]): string {
  let bestStart = -1;
  let bestLength = 0;

  for (let start = 0; start < groups.length; start++) {
    let length = 0;

    while (start + length < groups.length && groups[start + length] === '0') length++;

    if (length > bestLength && length > 1) {
      bestStart = start;
      bestLength = length;
    }
  }

  if (bestStart < 0) return groups.join(':');

  return `${groups.slice(0, bestStart).join(':')}::${groups.slice(bestStart + bestLength).join(':')}`;
}

/** Whether `address` lies in `cidr` (same family). */
export function cidrContainsAddress(cidr: string, address: string): boolean {
  const [network, prefixRaw] = cidr.split('/');
  const networkBytes = addressBytes(network);
  const bytes = addressBytes(address);

  if (!networkBytes || !bytes || networkBytes.length !== bytes.length) return false;

  const prefixLength = prefixRaw === undefined ? bytes.length * 8 : Number.parseInt(prefixRaw, 10);

  for (let bit = 0; bit < prefixLength; bit++) {
    const mask = 1 << (7 - (bit & 7));

    if ((networkBytes[bit >> 3] & mask) !== (bytes[bit >> 3] & mask)) return false;
  }

  return true;
}

export function isPrivateAddress(address: string): boolean {
  return PRIVATE_RANGES.some((range) => cidrContainsAddress(range, address));
}

function routeCidr(route: DetectedRoute): string {
  return route.destination.includes('/')
    ? route.destination
    : `${route.destination}/${route.family === 'ipv4' ? 32 : 128}`;
}

/**
 * Private subnets of the server: private addresses (RFC 1918, CGNAT, ULA) on interfaces other than the primary one
 * (virtual interfaces and interfaces owned by a module excluded), with the subnet taken from the interface route that
 * covers the address (Hetzner puts a /32 on the interface and routes the network via a gateway), plus further private
 * routes of those interfaces. The provider's private IP (`serverInfoSnapshot.privateIp`) is always included.
 */
export function classifyPrivateNetworks(params: {
  interfaces: readonly DetectedInterface[];
  routes: readonly DetectedRoute[];
  primaryInterface: string | null;
  providerPrivateIp?: string | null;
  isOwnedInterface?: (name: string) => boolean;
}): DetectedPrivateNetwork[] {
  const result: DetectedPrivateNetwork[] = [];
  const seen = new Set<string>();
  const providerIp = params.providerPrivateIp?.trim().toLowerCase() || null;
  const push = (entry: DetectedPrivateNetwork): void => {
    const key = `${entry.interface} ${entry.cidr}`;

    if (seen.has(key)) return;

    seen.add(key);
    result.push(entry);
  };

  for (const iface of params.interfaces) {
    if (iface.loopback) continue;

    const excluded =
      iface.name === params.primaryInterface ||
      VIRTUAL_INTERFACE_PREFIXES.some((prefix) => iface.name.startsWith(prefix)) ||
      !!params.isOwnedInterface?.(iface.name);
    const routes = params.routes.filter(
      (route) => route.device === iface.name && route.destination !== 'default' && route.destination.length > 0,
    );
    let attached = false;

    for (const address of iface.addresses) {
      if (address.scope !== 'global') continue;

      const providerMatch = !!providerIp && address.address.toLowerCase() === providerIp;

      if (!providerMatch && (excluded || !isPrivateAddress(address.address))) continue;

      const max = address.family === 'ipv4' ? 32 : 128;
      const covering = routes
        .filter((route) => route.family === address.family)
        .map((route) => routeCidr(route))
        .filter((cidr) => {
          const prefix = Number.parseInt(cidr.split('/')[1] ?? '', 10);

          return prefix < max && cidrContainsAddress(cidr, address.address);
        })
        .sort((a, b) => Number.parseInt(b.split('/')[1], 10) - Number.parseInt(a.split('/')[1], 10))[0];
      const cidr =
        covering ??
        networkOfAddress(address.address, address.prefixLength) ??
        `${address.address}/${address.prefixLength}`;

      attached = true;
      push({
        interface: iface.name,
        cidr,
        address: address.address,
        family: address.family,
        source: 'address',
        providerMatch,
      });
    }

    if (!attached) continue;

    for (const route of routes) {
      const cidr = routeCidr(route);
      const [network, prefix] = cidr.split('/');
      const max = route.family === 'ipv4' ? 32 : 128;

      if (Number.parseInt(prefix, 10) >= max || !isPrivateAddress(network)) continue;

      push({ interface: iface.name, cidr, address: null, family: route.family, source: 'route', providerMatch: false });
    }
  }

  return result;
}

/** Container plumbing: their addresses belong to Docker / Kubernetes, not to the server. */
const CONTAINER_INTERFACE_PREFIXES = [
  'docker',
  'br-',
  'veth',
  'virbr',
  'lxcbr',
  'lxdbr',
  'cni',
  'flannel',
  'cali',
  'cilium',
  'kube',
  'podman',
];

/**
 * Addresses of the server's own interfaces with global scope (no loopback or link-local addresses; container bridges
 * and veths excluded), sorted private first, then by interface and address.
 */
export function bindableAddresses(
  interfaces: readonly DetectedInterface[],
  primaryInterface: string | null,
): BindableAddress[] {
  const result: BindableAddress[] = [];
  const seen = new Set<string>();

  for (const iface of interfaces) {
    if (iface.loopback || iface.kind === 'loopback' || iface.kind === 'veth' || iface.kind === 'bridge') continue;

    if (CONTAINER_INTERFACE_PREFIXES.some((prefix) => iface.name.startsWith(prefix))) continue;

    for (const entry of iface.addresses) {
      if (entry.scope !== 'global' || seen.has(entry.address) || isIP(entry.address) === 0) continue;

      seen.add(entry.address);
      result.push({
        address: entry.address,
        family: entry.family,
        interface: iface.name,
        interfaceKind: iface.kind ?? null,
        private: isPrivateAddress(entry.address),
        primary: iface.name === primaryInterface,
      });
    }
  }

  return result.sort(
    (a, b) =>
      Number(a.private === false) - Number(b.private === false) ||
      a.interface.localeCompare(b.interface) ||
      a.family.localeCompare(b.family) ||
      a.address.localeCompare(b.address),
  );
}
