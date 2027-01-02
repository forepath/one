import { condition } from '../testing/alert-fixtures.testing';

import { assertOwnRule, countOverrides, originNameOf, toAlertRuleDto } from './alert-rules.utils';

describe('rules', () => {
  const rule = (over: object = {}): never =>
    ({ id: 'r', origin: 'preset', originKey: 'p:1', enabledOverride: true, condition, ...over }) as never;

  it('count as changed per preset', () => {
    expect(countOverrides([rule(), rule({ originKey: 'q:1' }), rule({ enabledOverride: false })], 'p')).toBe(1);
  });

  it('can only be changed when they are own ones', () => {
    expect(() => assertOwnRule(rule({ origin: 'own' }))).not.toThrow();
    expect(() => assertOwnRule(rule())).toThrow('predefined');
  });

  it('are shown with the unit of their signal and only a mute that still applies', () => {
    expect(toAlertRuleDto(rule({ mutedUntil: new Date(0) }), 'Base', 'p')).toMatchObject({
      unit: 'percent',
      mutedUntil: null,
      state: 'ok',
      originName: 'Base',
      presetId: 'p',
    });
    expect(originNameOf(rule(), [{ originKey: 'p:1', originName: 'Example' } as never])).toBe('Example');
    expect(originNameOf(rule(), [])).toBeNull();
  });
});
