import type { NetworkFirewallPresetSpec, NetworkPresetRule } from '../../types/network-presets.types';

import { normalizeOverrides, normalizePresetSpec, pruneOverrides, samePresetSpec } from './presets.utils';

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

describe('content of presets', () => {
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
