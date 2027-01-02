import { isIP } from 'node:net';

import {
  isValidationError,
  type NetworkHostState,
  parseCidr,
  type ValidationResult,
} from '@decabill/network-manager-api';

import type { IpsBuiltinRange, IpsBuiltinReason, IpsHostState } from '../../types/network-ips.types';
import { cidrContainsAddress } from '../detect/private-networks.utils';

const LOCAL_RANGES = ['127.0.0.0/8', '::1/128', 'fe80::/10'];

/**
 * Networks that can never be blocked: loopback and link-local, the addresses Decabill connects from, the server's own
 * addresses, its gateways, and the networks behind it (Interconnect, containers, attached private networks). A blocked
 * gateway or peer would cut the server off, and a container behind a proxy would block every visitor at once.
 */
export function builtinIpsRanges(state: NetworkHostState, decabillSources: readonly string[]): IpsBuiltinRange[] {
  const ranges = new Map<string, IpsBuiltinReason>();
  const add = (raw: string | null | undefined, reason: IpsBuiltinReason): void => {
    const cidr = raw ? parseCidr(raw, { allowHostBits: true }) : null;

    if (!cidr || isValidationError(cidr) || cidr.value.prefixLength === 0) return;

    const value = networkOf(cidr.value.address, cidr.value.prefixLength);

    if (value && !ranges.has(value)) ranges.set(value, reason);
  };

  LOCAL_RANGES.forEach((range) => add(range, 'local'));
  decabillSources.forEach((source) => add(source, 'decabill'));

  const interconnect = new Set<string>();

  for (const iface of state.interfaces) {
    const isInterconnect = iface.name.startsWith('dic-');
    const isContainer = /^(docker\d*|docker_gwbridge|br-|cni|podman|virbr)/.test(iface.name);

    if (isInterconnect) interconnect.add(iface.name);

    for (const address of iface.addresses) {
      add(address.address, 'server');

      if (isInterconnect || isContainer) {
        add(`${address.address}/${address.prefixLength}`, isInterconnect ? 'interconnect' : 'containers');
      }
    }
  }

  for (const route of state.routes) {
    if (route.gateway) add(route.gateway, 'gateway');

    if (route.device && interconnect.has(route.device) && route.destination !== 'default') {
      add(route.destination, 'interconnect');
    }
  }

  for (const network of state.privateNetworks) add(network.cidr, 'private');

  return [...ranges].map(([value, reason]) => ({ value, reason }));
}

/** The network that protects `address` from being blocked, null when it may be blocked. */
export function protectedIpsRange(address: string, ranges: readonly string[]): string | null {
  return ranges.find((range) => cidrContainsAddress(range, address)) ?? null;
}

/** A single address to block or unblock (never a network), normalized. */
export function normalizeBlockAddress(raw: unknown): ValidationResult<string> {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const version = isIP(value);

  if (version === 0 || value.includes('%')) return { error: 'Invalid IP address' };

  // Rebuilt from the numbers of the address: no text of the caller ever reaches a server command.
  if (version === 4) return { value: value.split('.').map(Number).join('.') };

  const groups = expandIpv6(value);

  if (!groups) return { error: 'Invalid IP address' };

  // Canonical text form, so the same address is always found again.
  const text = groups.map((group) => group.toString(16)).join(':');
  const canonical = new URL(`http://[${text}]/`).hostname.slice(1, -1);

  return canonical.startsWith('::ffff:') ? { error: 'Use the IPv4 address' } : { value: canonical };
}

export function inRange(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** `address/prefix` with the host bits cleared. */
function networkOf(address: string, prefixLength: number): string | null {
  if (isIP(address) === 4) {
    const bits = address.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
    const size = 2 ** (32 - prefixLength);
    const network = Math.floor(bits / size) * size;

    return `${[24, 16, 8, 0].map((shift) => Math.floor(network / 2 ** shift) % 256).join('.')}/${prefixLength}`;
  }

  const groups = expandIpv6(address);

  if (!groups) return null;

  const masked = groups.map((group, index) => {
    const keep = Math.max(0, Math.min(16, prefixLength - index * 16));

    return group & (0xffff << (16 - keep)) & 0xffff;
  });

  return `${new URL(`http://[${masked.map((group) => group.toString(16)).join(':')}]/`).hostname.slice(1, -1)}/${prefixLength}`;
}

function expandIpv6(address: string): number[] | null {
  if (address.includes('%')) return null;

  const hostname = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const [head, tail] = hostname.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;

  return [...left, ...Array.from({ length: fill }, () => '0'), ...right].map((group) => Number.parseInt(group, 16));
}

/** Decabill addresses remembered per server (they change when the API moves). */
const MAX_SOURCES = 5;

/** Addresses Decabill connects from: the remembered ones and the current one. */
export function knownSources(ips: Pick<IpsHostState, 'source' | 'sources'>): string[] {
  return ips.source && !ips.sources.includes(ips.source)
    ? [...ips.sources, ips.source].slice(-MAX_SOURCES)
    : ips.sources;
}
