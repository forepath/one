import { FIREWALL_PRESET, OFFICE_RULE } from '../testing/network-presets.testing';

import {
  choosesFamily,
  hasPort,
  isPresetRuleValid,
  newPresetRule,
  overridesFor,
  presetForm,
  presetRuleInput,
} from './network-preset-forms.utils';

describe('network preset forms', () => {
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

  it('asks for a family only without an address', () => {
    expect(hasPort({ protocol: 'gre' })).toBe(false);
    expect(choosesFamily({ source: ' ', destination: '' })).toBe(true);
    expect(choosesFamily({ source: '', destination: '10.0.0.1' })).toBe(false);
  });
});
