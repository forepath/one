import { randomUUID } from 'node:crypto';

import {
  canonical,
  isValidationError,
  normalizeFirewallRule,
  sameRule,
  type ValidationResult,
} from '@decabill/network-manager-api';

import {
  MAX_NETWORK_PRESET_DESCRIPTION_LENGTH,
  MAX_NETWORK_PRESET_NAME_LENGTH,
  MAX_NETWORK_PRESET_RULES,
  type NetworkPresetKind,
} from '../../constants/network-presets.constants';
import type { NetworkPresetRule, NetworkPresetRuleInput, NetworkPresetSpec } from '../../types/network-presets.types';
import { normalizeIpsConfig } from '../ips/ips-config.utils';

import { isFirewallPresetSpec } from './preset-specs.utils';

export function normalizePresetName(raw: unknown): ValidationResult<string> {
  const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';

  return name && name.length <= MAX_NETWORK_PRESET_NAME_LENGTH
    ? { value: name }
    : { error: `The name must have 1 to ${MAX_NETWORK_PRESET_NAME_LENGTH} characters` };
}

export function normalizePresetDescription(raw: unknown): ValidationResult<string> {
  const description = typeof raw === 'string' ? raw.trim() : '';

  return description.length <= MAX_NETWORK_PRESET_DESCRIPTION_LENGTH
    ? { value: description }
    : { error: `The description must have at most ${MAX_NETWORK_PRESET_DESCRIPTION_LENGTH} characters` };
}

/** Content of a preset. Rule ids of `current` are kept, unknown ones are replaced. */
export function normalizePresetSpec(
  kind: NetworkPresetKind,
  input: { rules?: unknown; ips?: unknown },
  current?: NetworkPresetSpec,
): ValidationResult<NetworkPresetSpec> {
  if (kind === 'ips') {
    return normalizeIpsConfig(
      (input.ips ?? {}) as Record<string, unknown>,
      current && !isFirewallPresetSpec(current) ? current : undefined,
    );
  }

  if (!Array.isArray(input.rules)) return { error: 'rules must be a list' };

  if (input.rules.length > MAX_NETWORK_PRESET_RULES) {
    return { error: `At most ${MAX_NETWORK_PRESET_RULES} rules per preset` };
  }

  const known = new Set(current && isFirewallPresetSpec(current) ? current.rules.map((rule) => rule.id) : []);
  const rules: NetworkPresetRule[] = [];

  for (const [index, raw] of (input.rules as NetworkPresetRuleInput[]).entries()) {
    const spec = normalizeFirewallRule(raw ?? {});

    if (isValidationError(spec)) return { error: `Rule ${index + 1}: ${spec.error}` };

    const enabled = raw.enabled ?? true;

    if (typeof enabled !== 'boolean') return { error: `Rule ${index + 1}: invalid enabled` };

    if (rules.some((rule) => sameRule(rule, spec.value))) return { error: `Rule ${index + 1} is listed twice` };

    const id = typeof raw.id === 'string' && known.has(raw.id) ? raw.id : randomUUID();

    known.delete(id);
    rules.push({ ...spec.value, id, enabled });
  }

  return { value: { rules } };
}

export function samePresetSpec(a: NetworkPresetSpec, b: NetworkPresetSpec): boolean {
  return canonical(a) === canonical(b);
}

/**
 * Overrides of one service: only rules or protections of the preset, and only where they differ from it (switching a
 * rule back to what the preset says removes the override).
 */
export function normalizeOverrides(raw: unknown, spec: NetworkPresetSpec): ValidationResult<Record<string, boolean>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { error: 'overrides must be an object' };

  const defaults = new Map(presetEntries(spec));
  const overrides: Record<string, boolean> = {};

  for (const [ref, enabled] of Object.entries(raw)) {
    if (!defaults.has(ref) || typeof enabled !== 'boolean') return { error: 'Unknown rule' };

    if (defaults.get(ref) !== enabled) overrides[ref] = enabled;
  }

  return { value: overrides };
}

/** Overrides that still mean something for `spec` (rules may be gone, or the preset now says the same). */
export function pruneOverrides(
  overrides: Readonly<Record<string, boolean>>,
  spec: NetworkPresetSpec,
): Record<string, boolean> {
  const defaults = new Map(presetEntries(spec));

  return Object.fromEntries(
    Object.entries(overrides).filter(([ref, enabled]) => defaults.has(ref) && defaults.get(ref) !== enabled),
  );
}

function presetEntries(spec: NetworkPresetSpec): [string, boolean][] {
  return isFirewallPresetSpec(spec)
    ? spec.rules.map((rule) => [rule.id, rule.enabled])
    : spec.protections.map((protection) => [protection.key, protection.enabled]);
}
