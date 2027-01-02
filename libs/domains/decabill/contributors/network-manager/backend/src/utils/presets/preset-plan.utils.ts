import { type NetworkFirewallRuleSpec, sameRule } from '@decabill/network-manager-api';

import type { NetworkPresetIssue } from '../../constants/network-presets.constants';
import type { NetworkPresetRule, PresetPlanRow, PresetRulePlan } from '../../types/network-presets.types';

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

  const matches = (row: T, rule: NetworkPresetRule): boolean =>
    row.presetRuleId === rule.id &&
    row.backend === params.backend &&
    sameRule(row.spec, rule) &&
    row.spec.comment === rule.comment;
  const kept = own.filter((row) => wanted.some((rule) => matches(row, rule)));
  const prefix = kept.every((row, index) => wanted[index] !== undefined && matches(row, wanted[index]));

  if (!prefix) return { kept: [], removed: own, added: wanted, issues };

  return { kept, removed: own.filter((row) => !kept.includes(row)), added: wanted.slice(kept.length), issues };
}

/** Rule of a preset as it is stored on a service. */
export function presetRuleSpec(rule: NetworkPresetRule): NetworkFirewallRuleSpec {
  const { id: _id, enabled: _enabled, ...spec } = rule;

  return spec;
}
