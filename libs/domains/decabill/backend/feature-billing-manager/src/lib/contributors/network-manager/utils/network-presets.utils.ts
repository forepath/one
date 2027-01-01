import { randomUUID } from 'node:crypto';

import {
  MAX_NETWORK_PRESET_DESCRIPTION_LENGTH,
  MAX_NETWORK_PRESET_NAME_LENGTH,
  MAX_NETWORK_PRESET_RULES,
  type NetworkPresetIssue,
  type NetworkPresetKind,
} from '../constants/network-presets.constants';

import { normalizeIpsConfig, type NetworkIpsConfig } from './network-ips-config.utils';
import {
  isValidationError,
  normalizeFirewallRule,
  type NetworkFirewallRuleInput,
  type NetworkFirewallRuleSpec,
  type ValidationResult,
} from './network-manager-validation.utils';

/** Rule of a firewall preset. The id stays the same over versions: overrides and server rules refer to it. */
export interface NetworkPresetRule extends NetworkFirewallRuleSpec {
  id: string;
  enabled: boolean;
}

export interface NetworkFirewallPresetSpec {
  rules: NetworkPresetRule[];
}

export type NetworkPresetSpec = NetworkFirewallPresetSpec | NetworkIpsConfig;

export interface NetworkPresetRuleInput extends NetworkFirewallRuleInput {
  id?: unknown;
  enabled?: unknown;
}

export function isFirewallPresetSpec(spec: NetworkPresetSpec): spec is NetworkFirewallPresetSpec {
  return 'rules' in spec;
}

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

/** Same match (comments ignored; missing chain = input, missing interfaces / destination = any). */
export function sameRule(a: NetworkFirewallRuleSpec, b: NetworkFirewallRuleSpec): boolean {
  return (
    a.action === b.action &&
    a.protocol === b.protocol &&
    a.portFrom === b.portFrom &&
    a.portTo === b.portTo &&
    a.source === b.source &&
    a.family === b.family &&
    (a.chain ?? 'input') === (b.chain ?? 'input') &&
    (a.inInterface ?? null) === (b.inInterface ?? null) &&
    (a.outInterface ?? null) === (b.outInterface ?? null) &&
    (a.destination ?? null) === (b.destination ?? null)
  );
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

/** Rule row on a server, as far as planning needs it. */
export interface PresetPlanRow {
  id: string;
  backend: string;
  spec: NetworkFirewallRuleSpec;
  ownerModule: string | null;
  presetAssignmentId: string | null;
  presetRuleId: string | null;
}

export interface PresetRulePlan<T extends PresetPlanRow> {
  /** Rows of the preset that stay as they are. */
  kept: T[];
  removed: T[];
  /** Rules to add, in the preset's order. */
  added: NetworkPresetRule[];
  issues: NetworkPresetIssue[];
}

/**
 * What one server has to change for a preset. Rules the server cannot take are left out and reported; a rule another
 * row of the service already covers is reported as a duplicate. The order of rules decides on every backend, so unless
 * the change only removes rules or appends new ones, all rules of the preset are written again.
 */
export function planPresetRules<T extends PresetPlanRow>(params: {
  assignmentId: string;
  rules: readonly NetworkPresetRule[];
  overrides: Readonly<Record<string, boolean>>;
  rows: readonly T[];
  backend: string;
  /** Most rules of the service. */
  limit: number;
  /** Reason a rule cannot be used on this server, null when it can. */
  check: (rule: NetworkPresetRule) => NetworkPresetIssue['code'] | null;
}): PresetRulePlan<T> {
  const own = params.rows.filter((row) => row.presetAssignmentId === params.assignmentId);
  const others = params.rows.filter((row) => row.presetAssignmentId !== params.assignmentId);
  const issues: NetworkPresetIssue[] = [];
  const wanted: NetworkPresetRule[] = [];

  for (const rule of params.rules) {
    if (!(params.overrides[rule.id] ?? rule.enabled)) continue;

    const issue = params.check(rule);

    if (issue) {
      issues.push({ ref: rule.id, code: issue });
    } else if (others.some((row) => !row.ownerModule && row.backend === params.backend && sameRule(row.spec, rule))) {
      issues.push({ ref: rule.id, code: 'duplicate' });
    } else if (others.length + wanted.length >= params.limit) {
      issues.push({ ref: rule.id, code: 'limit' });
    } else {
      wanted.push(rule);
    }
  }

  const matches = (row: T, rule: NetworkPresetRule) =>
    row.presetRuleId === rule.id &&
    row.backend === params.backend &&
    sameRule(row.spec, rule) &&
    row.spec.comment === rule.comment;
  const kept = own.filter((row) => wanted.some((rule) => matches(row, rule)));
  const prefix = kept.every((row, index) => wanted[index] !== undefined && matches(row, wanted[index]));

  if (!prefix) return { kept: [], removed: own, added: wanted, issues };

  return { kept, removed: own.filter((row) => !kept.includes(row)), added: wanted.slice(kept.length), issues };
}

/** Key order of jsonb is not the one that was written: compare independent of it. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : entry,
  );
}

/** Rule of a preset as it is stored on a service. */
export function presetRuleSpec(rule: NetworkPresetRule): NetworkFirewallRuleSpec {
  const { id: _id, enabled: _enabled, ...spec } = rule;

  return spec;
}
