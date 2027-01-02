import type { NetworkPresetRule, PresetPlanRow } from '../../types/network-presets.types';

import { planPresetRules, presetRuleSpec } from './preset-plan.utils';

function rule(id: string, port: number, extra: Partial<NetworkPresetRule> = {}): NetworkPresetRule {
  return {
    id,
    enabled: true,
    action: 'allow',
    protocol: 'tcp',
    portFrom: port,
    portTo: port,
    source: null,
    family: 'both',
    comment: '',
    ...extra,
  };
}

function row(from: NetworkPresetRule, extra: Partial<PresetPlanRow> = {}): PresetPlanRow {
  return {
    id: `row-${from.id}`,
    backend: 'ufw',
    spec: presetRuleSpec(from),
    ownerModule: null,
    presetAssignmentId: 'a1',
    presetRuleId: from.id,
    ...extra,
  };
}

const plan = (
  rules: NetworkPresetRule[],
  rows: PresetPlanRow[],
  extra: Partial<Parameters<typeof planPresetRules>[0]> = {},
) =>
  planPresetRules({
    assignmentId: 'a1',
    rules,
    overrides: {},
    rows,
    backend: 'ufw',
    limit: 200,
    check: () => null,
    ...extra,
  });

describe('planPresetRules', () => {
  const [a, b, c] = [rule('a', 443), rule('b', 80), rule('c', 25)];

  it('adds only new rules at the end', () => {
    const rows = [row(a), row(b)];

    expect(plan([a, b, c], rows)).toEqual({ kept: rows, removed: [], added: [c], issues: [] });
  });

  it('only removes rules that are gone or switched off', () => {
    expect(plan([a, b, c], [row(a), row(b), row(c)], { overrides: { b: false } })).toEqual(
      expect.objectContaining({ removed: [expect.objectContaining({ id: 'row-b' })], added: [] }),
    );
  });

  it('writes everything again when the order changes', () => {
    const result = plan([c, a, b], [row(a), row(b)]);

    expect(result.kept).toEqual([]);
    expect(result.removed).toHaveLength(2);
    expect(result.added).toEqual([c, a, b]);
  });

  it('moves the rules to another firewall backend', () => {
    const result = plan([a], [row(a)], { backend: 'nftables' });

    expect(result.removed).toHaveLength(1);
    expect(result.added).toEqual([a]);
  });

  it('reports duplicates, unusable rules and the limit instead of failing', () => {
    const own = row(a, { id: 'own', presetAssignmentId: null, presetRuleId: null });
    const module = row(b, { id: 'module', presetAssignmentId: null, presetRuleId: null, ownerModule: 'interconnect' });

    expect(
      plan([a, b, c], [own, module], { check: (candidate) => (candidate.id === 'c' ? 'protected_port' : null) }),
    ).toEqual(
      expect.objectContaining({
        added: [b],
        issues: [
          { ref: 'a', code: 'duplicate' },
          { ref: 'c', code: 'protected_port' },
        ],
      }),
    );
    expect(plan([a, b], [], { limit: 1 })).toEqual(
      expect.objectContaining({ added: [a], issues: [{ ref: 'b', code: 'limit' }] }),
    );
  });
});
