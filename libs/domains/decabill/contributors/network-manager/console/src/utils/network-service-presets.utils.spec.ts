import { IPS_STATE, SERVICE_PRESET } from '../testing/network-presets.testing';

import { listEnabledEntries, listPresetEntries } from './network-service-presets.utils';

describe('entries of a preset', () => {
  it('are rules or protections', () => {
    expect(listPresetEntries(SERVICE_PRESET)[0]).toEqual({
      ref: 'rule-web',
      enabled: true,
      label: 'Allow 443/tcp (Web)',
    });
    expect(listPresetEntries({ ...SERVICE_PRESET, kind: 'ips', rules: null, ips: IPS_STATE })[0].label).toBe(
      'SSH logins',
    );
    expect(listPresetEntries(null)).toEqual([]);
  });

  it('are on with what the service switched', () => {
    expect(listEnabledEntries({ ...SERVICE_PRESET, overrides: { 'rule-office': true } })).toEqual([
      'rule-web',
      'rule-office',
    ]);
  });
});
