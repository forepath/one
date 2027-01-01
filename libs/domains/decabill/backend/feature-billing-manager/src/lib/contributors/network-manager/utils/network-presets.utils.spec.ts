import {
  normalizeOverrides,
  normalizePresetSpec,
  planPresetRules,
  presetRuleSpec,
  pruneOverrides,
  samePresetSpec,
  type NetworkFirewallPresetSpec,
  type NetworkPresetRule,
  type PresetPlanRow,
} from './network-presets.utils';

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

describe('preset content', () => {
  it('keeps the ids of known rules and replaces unknown ones', () => {
    const first = normalizePresetSpec('firewall', { rules: [{ action: 'allow', protocol: 'tcp', port: '443' }] });
    const spec = (first as { value: NetworkFirewallPresetSpec }).value;
    const second = normalizePresetSpec(
      'firewall',
      {
        rules: [
          { id: spec.rules[0].id, action: 'allow', protocol: 'tcp', port: '8443', enabled: false },
          { id: '11111111-1111-4111-8111-111111111111', action: 'deny', protocol: 'tcp', port: '25' },
        ],
      },
      spec,
    ) as { value: NetworkFirewallPresetSpec };

    expect(second.value.rules[0]).toEqual(
      expect.objectContaining({ id: spec.rules[0].id, portFrom: 8443, enabled: false }),
    );
    expect(second.value.rules[1].id).not.toBe('11111111-1111-4111-8111-111111111111');
  });

  it.each([
    [{ rules: 'x' }],
    [{ rules: [{ action: 'allow', protocol: 'tcp', port: '443', chain: 'forward' }] }],
    [{ rules: [{ action: 'allow', protocol: 'tcp', port: '443', inInterface: 'dic-*' }] }],
    [
      {
        rules: [
          { action: 'allow', protocol: 'tcp', port: '443' },
          { action: 'allow', protocol: 'tcp', port: '443', comment: 'again' },
        ],
      },
    ],
    [
      {
        rules: Array.from({ length: 101 }, (_, index) => ({ action: 'allow', protocol: 'tcp', port: `${index + 1}` })),
      },
    ],
  ])('rejects invalid rules %#', (input) => {
    expect(normalizePresetSpec('firewall', input)).toEqual({ error: expect.any(String) });
  });

  it('compares content independent of the key order', () => {
    const a = rule('r1', 443);
    const reordered = Object.fromEntries(Object.entries(a).reverse()) as unknown as NetworkPresetRule;

    expect(samePresetSpec({ rules: [a] }, { rules: [reordered] })).toBe(true);
    expect(samePresetSpec({ rules: [a] }, { rules: [{ ...a, enabled: false }] })).toBe(false);
  });

  it('stores only overrides that differ from the preset', () => {
    const spec = { rules: [rule('r1', 443), rule('r2', 80, { enabled: false })] };

    expect(normalizeOverrides({ r1: true, r2: true }, spec)).toEqual({ value: { r2: true } });
    expect(normalizeOverrides({ r9: true }, spec)).toHaveProperty('error');
    expect(normalizeOverrides({ r1: 'no' }, spec)).toHaveProperty('error');
    expect(normalizeOverrides([], spec)).toHaveProperty('error');
    expect(pruneOverrides({ r1: false, r2: false, r9: true }, spec)).toEqual({ r1: false });
  });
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
