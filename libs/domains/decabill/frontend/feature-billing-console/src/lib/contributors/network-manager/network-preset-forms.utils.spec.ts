import {
  ipsForm,
  ipsSettings,
  isIpsFormValid,
  isPresetRuleValid,
  newPresetRule,
  newProtection,
  overridesFor,
  presetForm,
  presetRuleInput,
} from './network-preset-forms.utils';
import { FIREWALL_PRESET, IPS_STATE, OFFICE_RULE } from './network-presets.test-fixtures';

describe('network preset forms', () => {
  it('lists the protections that are on and shows times in minutes', () => {
    const form = ipsForm(IPS_STATE);

    expect(form.protections).toEqual([
      { key: 'sshd', maxRetries: 5, findMinutes: 10, banMinutes: 60 },
      { key: 'nginx-auth', maxRetries: 5, findMinutes: 10, banMinutes: '' },
    ]);
    expect(form.allowlist).toEqual([{ value: '203.0.113.0/24' }]);
  });

  it('sends every protection: missing ones off, an empty time as "until unblocked"', () => {
    const settings = ipsSettings(ipsForm(IPS_STATE));

    expect(settings.mode).toBe('block');
    expect(settings.protections).toHaveLength(12);
    expect(settings.protections).toEqual(
      expect.arrayContaining([
        { key: 'sshd', enabled: true, maxRetries: 5, findTime: 600, banTime: 3600 },
        { key: 'nginx-auth', enabled: true, maxRetries: 5, findTime: 600, banTime: -1 },
        { key: 'dovecot', enabled: false },
      ]),
    );
  });

  it('starts new settings with SSH and repeat offenders in detect-only mode', () => {
    const form = ipsForm(null);

    expect(form.mode).toBe('detect');
    expect(form.protections.map((row) => row.key)).toEqual(['sshd', 'recidive']);
    expect(isIpsFormValid(form)).toBe(true);
  });

  it.each([
    ['retries', { maxRetries: 0 }],
    ['fractions of retries', { maxRetries: '2.5' }],
    ['empty find time', { findMinutes: '' }],
    ['a time below one minute', { banMinutes: 0.5 }],
    ['a time above one year', { findMinutes: 600_000 }],
  ])('rejects %s', (_name, change) => {
    expect(isIpsFormValid({ ...ipsForm(null), protections: [{ ...newProtection('sshd'), ...change }] })).toBe(false);
  });

  it('rejects protections listed twice and wrong allowlist entries', () => {
    const form = ipsForm(null);

    expect(isIpsFormValid({ ...form, protections: [newProtection('sshd'), newProtection('sshd')] })).toBe(false);
    expect(isIpsFormValid({ ...form, allowlist: [{ value: 'office' }] })).toBe(false);
    expect(isIpsFormValid({ ...form, allowlist: [{ value: ' ' }] })).toBe(true);
  });

  it('keeps the ids of rules and leaves empty fields out', () => {
    const [web, office] = presetForm(FIREWALL_PRESET).rules;

    expect(presetRuleInput(web)).toEqual({
      id: 'rule-web',
      enabled: true,
      action: 'allow',
      protocol: 'tcp',
      port: '443',
      family: 'both',
      comment: 'Web',
    });
    // The family follows from the address.
    expect(presetRuleInput(office)).toEqual({
      id: 'rule-office',
      enabled: false,
      action: 'allow',
      protocol: 'tcp',
      port: '5432',
      source: OFFICE_RULE.source,
    });
  });

  it('sends no port for protocols without ports', () => {
    expect(presetRuleInput({ ...newPresetRule(), protocol: 'icmp', port: '80' })).not.toHaveProperty('port');
    expect(isPresetRuleValid({ ...newPresetRule(), port: '99999' })).toBe(false);
    expect(isPresetRuleValid({ ...newPresetRule(), source: 'everyone' })).toBe(false);
    expect(isPresetRuleValid({ ...newPresetRule(), port: '8000-8100', source: '10.0.0.0/8' })).toBe(true);
  });

  it('stores only switches that differ from the preset', () => {
    const entries = [
      { ref: 'a', enabled: true },
      { ref: 'b', enabled: false },
      { ref: 'c', enabled: true },
    ];

    expect(overridesFor(entries, ['a', 'c'])).toEqual({});
    expect(overridesFor(entries, ['a', 'b'])).toEqual({ b: true, c: false });
  });
});
