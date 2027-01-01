import { isIP } from 'node:net';

import {
  MAX_NETWORK_IPS_ALLOWLIST,
  MAX_NETWORK_IPS_RETRIES,
  MAX_NETWORK_IPS_SECONDS,
  MIN_NETWORK_IPS_RETRIES,
  MIN_NETWORK_IPS_SECONDS,
  NETWORK_IPS_MODES,
  NETWORK_IPS_PROTECTION_KEYS,
  type NetworkIpsMode,
  type NetworkIpsProtectionKey,
} from '../constants/network-ips.constants';

import { cidrContainsAddress } from './network-manager-detect.utils';
import type { NetworkHostState } from './network-manager-overview.utils';
import { isValidationError, parseCidr, type ValidationResult } from './network-manager-validation.utils';

export interface NetworkIpsProtection {
  key: NetworkIpsProtectionKey;
  enabled: boolean;
  maxRetries: number;
  /** Seconds in which the failures have to happen. */
  findTime: number;
  /** Seconds an address stays blocked; -1 = until it is unblocked. */
  banTime: number;
}

/** Settings of IDS / IPS: of one service, or of a preset. */
export interface NetworkIpsConfig {
  mode: NetworkIpsMode;
  protections: NetworkIpsProtection[];
  /** Networks that are never blocked (besides the built-in ones). */
  allowlist: string[];
}

const DEFAULT_PROTECTION = { maxRetries: 5, findTime: 600, banTime: 3600 };

/** Defaults per protection: SSH and repeat offenders on, everything else off until it is chosen. */
export function defaultIpsProtection(key: NetworkIpsProtectionKey): NetworkIpsProtection {
  if (key === 'recidive') return { key, enabled: true, maxRetries: 5, findTime: 86_400, banTime: 604_800 };

  if (key === 'nginx-scan' || key === 'apache-scan')
    return { key, enabled: false, ...DEFAULT_PROTECTION, maxRetries: 10 };

  return { key, enabled: key === 'sshd', ...DEFAULT_PROTECTION };
}

export function defaultIpsConfig(): NetworkIpsConfig {
  return { mode: 'detect', protections: NETWORK_IPS_PROTECTION_KEYS.map(defaultIpsProtection), allowlist: [] };
}

/** Request values; missing protections keep their value of `base` (defaults for a new configuration). */
export function normalizeIpsConfig(
  input: { mode?: unknown; protections?: unknown; allowlist?: unknown },
  base: NetworkIpsConfig = defaultIpsConfig(),
): ValidationResult<NetworkIpsConfig> {
  const mode = input.mode ?? base.mode;

  if (!(NETWORK_IPS_MODES as readonly unknown[]).includes(mode)) return { error: 'mode must be detect or block' };

  const current = new Map(base.protections.map((protection) => [protection.key, protection]));
  const protections = new Map(
    NETWORK_IPS_PROTECTION_KEYS.map((key) => [key, current.get(key) ?? defaultIpsProtection(key)]),
  );

  if (input.protections !== undefined) {
    if (!Array.isArray(input.protections)) return { error: 'protections must be a list' };

    const seen = new Set<string>();

    for (const raw of input.protections as Partial<NetworkIpsProtection>[]) {
      const key = raw?.key as NetworkIpsProtectionKey;
      const known = protections.get(key);

      if (!known) return { error: 'Unknown protection' };

      if (seen.has(key)) return { error: 'A protection is listed twice' };

      seen.add(key);

      const next = {
        key,
        enabled: raw.enabled ?? known.enabled,
        maxRetries: raw.maxRetries ?? known.maxRetries,
        findTime: raw.findTime ?? known.findTime,
        banTime: raw.banTime ?? known.banTime,
      };

      if (typeof next.enabled !== 'boolean') return { error: 'enabled must be true or false' };

      if (!inRange(next.maxRetries, MIN_NETWORK_IPS_RETRIES, MAX_NETWORK_IPS_RETRIES)) {
        return { error: `maxRetries must be between ${MIN_NETWORK_IPS_RETRIES} and ${MAX_NETWORK_IPS_RETRIES}` };
      }

      if (!inRange(next.findTime, MIN_NETWORK_IPS_SECONDS, MAX_NETWORK_IPS_SECONDS)) {
        return { error: `findTime must be between ${MIN_NETWORK_IPS_SECONDS} and ${MAX_NETWORK_IPS_SECONDS} seconds` };
      }

      if (next.banTime !== -1 && !inRange(next.banTime, MIN_NETWORK_IPS_SECONDS, MAX_NETWORK_IPS_SECONDS)) {
        return {
          error: `banTime must be -1 or between ${MIN_NETWORK_IPS_SECONDS} and ${MAX_NETWORK_IPS_SECONDS} seconds`,
        };
      }

      protections.set(key, next);
    }
  }

  const allowlist = input.allowlist === undefined ? { value: base.allowlist } : normalizeAllowlist(input.allowlist);

  if (isValidationError(allowlist)) return allowlist;

  return {
    value: { mode: mode as NetworkIpsMode, protections: [...protections.values()], allowlist: allowlist.value },
  };
}

export function normalizeAllowlist(raw: unknown): ValidationResult<string[]> {
  if (!Array.isArray(raw)) return { error: 'allowlist must be a list' };

  if (raw.length > MAX_NETWORK_IPS_ALLOWLIST) return { error: `At most ${MAX_NETWORK_IPS_ALLOWLIST} allowed networks` };

  const result = new Set<string>();

  for (const value of raw) {
    const cidr = parseCidr(value);

    if (isValidationError(cidr)) return { error: `${String(value).slice(0, 64)}: ${cidr.error}` };

    // Everything allowed would switch the protection off silently.
    if (cidr.value.prefixLength === 0) return { error: 'The allowlist cannot contain every address' };

    result.add(cidr.value.cidr);
  }

  return { value: [...result] };
}

/** Overrides of one service switch single protections of a preset on or off; everything else follows the preset. */
export function effectiveIpsConfig(
  preset: NetworkIpsConfig,
  overrides: Readonly<Record<string, boolean>>,
  ownAllowlist: readonly string[],
): NetworkIpsConfig {
  return {
    mode: preset.mode,
    protections: preset.protections.map((protection) => ({
      ...protection,
      enabled: overrides[protection.key] ?? protection.enabled,
    })),
    allowlist: [...new Set([...preset.allowlist, ...ownAllowlist])],
  };
}

export type IpsBuiltinReason = 'local' | 'decabill' | 'server' | 'gateway' | 'interconnect' | 'containers' | 'private';

export interface IpsBuiltinRange {
  value: string;
  reason: IpsBuiltinReason;
}

const LOCAL_RANGES = ['127.0.0.0/8', '::1/128', 'fe80::/10'];

/**
 * Networks that can never be blocked: loopback and link-local, the addresses Decabill connects from, the server's own
 * addresses, its gateways, and the networks behind it (Interconnect, containers, attached private networks). A blocked
 * gateway or peer would cut the server off, and a container behind a proxy would block every visitor at once.
 */
export function builtinIpsRanges(state: NetworkHostState, decabillSources: readonly string[]): IpsBuiltinRange[] {
  const ranges = new Map<string, IpsBuiltinReason>();
  const add = (raw: string | null | undefined, reason: IpsBuiltinReason) => {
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

function inRange(value: unknown, min: number, max: number): boolean {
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
