import { isValidationError, parseCidr, type ValidationResult } from '@decabill/network-manager-api';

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
} from '../../constants/network-ips.constants';
import type { NetworkManagerPresetAssignmentEntity } from '../../entities/network-manager-preset-assignment.entity';
import type { NetworkIpsConfig, NetworkIpsProtection } from '../../types/network-ips.types';
import type { NetworkPresetSpec } from '../../types/network-presets.types';
import { isFirewallPresetSpec } from '../presets/preset-specs.utils';

import { inRange } from './ips-ranges.utils';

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

export function ipsSpec(spec: NetworkPresetSpec | null): NetworkIpsConfig {
  if (!spec || isFirewallPresetSpec(spec)) throw new Error('Not an IDS / IPS preset');

  return spec;
}

/** Mode of the assigned IDS / IPS preset, null without one. */
export function assignedIpsMode(
  assignments: readonly NetworkManagerPresetAssignmentEntity[],
): NetworkIpsConfig['mode'] | null {
  const assignment = assignments.find(({ appliedSpec }) => appliedSpec);
  const spec = assignment?.appliedSpec;

  return assignment && spec && !isFirewallPresetSpec(spec)
    ? effectiveIpsConfig(spec, assignment.overrides, []).mode
    : null;
}
