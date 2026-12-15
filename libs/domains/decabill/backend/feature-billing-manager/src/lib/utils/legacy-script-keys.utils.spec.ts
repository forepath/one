import { upgradeLegacyScriptKeys, withLegacyScriptKeys } from './legacy-script-keys.utils';

describe('upgradeLegacyScriptKeys', () => {
  it('renames top-level and nested legacy keys', () => {
    expect(
      upgradeLegacyScriptKeys({
        service: 'custom',
        cloudInitConfigId: 'a',
        cloudInitConfigIds: ['a', 'b'],
        provisioningOptions: [{ type: 'custom', cloudInitConfigId: 'b' }, { type: 'none' }],
      }),
    ).toEqual({
      service: 'custom',
      scriptId: 'a',
      scriptIds: ['a', 'b'],
      provisioningOptions: [{ type: 'custom', scriptId: 'b' }, { type: 'none' }],
    });
  });

  it('keeps a current key over a legacy one', () => {
    expect(upgradeLegacyScriptKeys({ scriptId: 'new', cloudInitConfigId: 'old' })).toEqual({ scriptId: 'new' });
  });

  it('returns the same reference when nothing changes', () => {
    const config = { service: 'none', env: { A: '1' }, list: [1, 2] };

    expect(upgradeLegacyScriptKeys(config)).toBe(config);
    expect(upgradeLegacyScriptKeys(null)).toBeNull();
    expect(upgradeLegacyScriptKeys('x')).toBe('x');
  });
});

describe('withLegacyScriptKeys', () => {
  it('upgrades values read from the database and leaves writes to the inner transformer', () => {
    const inner = {
      to: jest.fn((v: unknown) => `enc:${JSON.stringify(v)}`),
      from: jest.fn(() => ({ cloudInitConfigId: 'x' })),
    };
    const transformer = withLegacyScriptKeys(inner);

    expect(transformer.from('enc')).toEqual({ scriptId: 'x' });
    expect(transformer.to({ scriptId: 'x' })).toBe('enc:{"scriptId":"x"}');
  });
});
