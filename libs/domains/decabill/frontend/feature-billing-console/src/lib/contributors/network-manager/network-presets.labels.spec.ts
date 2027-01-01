import {
  durationLabel,
  ipsProtectionLabel,
  networkErrorMessage,
  presetIssueLabel,
  presetRuleLabel,
} from './network-presets.labels';
import { OFFICE_RULE, WEB_RULE } from './network-presets.test-fixtures';
import { NETWORK_IPS_PROTECTION_KEYS } from './network-presets.types';

describe('network preset labels', () => {
  it('writes durations in their largest whole unit', () => {
    expect(durationLabel(600, 'en')).toBe('10 minutes');
    expect(durationLabel(86_400, 'en')).toBe('1 day');
    expect(durationLabel(5_400, 'en')).toBe('90 minutes');
    expect(durationLabel(90, 'en')).toBe('90 seconds');
    expect(durationLabel(7_200, 'de')).toBe('2 Stunden');
    expect(durationLabel(-1, 'en')).toBe('Until unblocked');
  });

  it('names every protection and shows unknown ones as they are', () => {
    const labels = NETWORK_IPS_PROTECTION_KEYS.map(ipsProtectionLabel);

    expect(new Set(labels).size).toBe(NETWORK_IPS_PROTECTION_KEYS.length);
    expect(labels).toContain('Web logins (nginx)');
    expect(ipsProtectionLabel('manual')).toBe('Blocked by hand');
    expect(ipsProtectionLabel('other')).toBe('other');
  });

  it('describes a rule in one line', () => {
    expect(presetRuleLabel(WEB_RULE)).toBe('Allow 443/tcp (Web)');
    expect(presetRuleLabel(OFFICE_RULE)).toBe('Allow 5432/tcp, 203.0.113.0/24');
    expect(presetRuleLabel({ ...WEB_RULE, protocol: 'icmp', port: null, comment: null })).toBe('Allow ICMP');
    expect(presetIssueLabel('service_missing')).toContain('not installed');
  });

  it('translates known error codes and falls back to the message', () => {
    expect(networkErrorMessage({ error: { code: 'NETWORK_PRESET_IN_USE', message: 'x' } })).toContain(
      'use this preset',
    );
    expect(networkErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a\nb');
    expect(networkErrorMessage({ error: { message: 'Port is invalid' } })).toBe('Port is invalid');
    expect(networkErrorMessage(null)).toBe('The request failed. Please try again.');
  });

  it('says how long to wait after a failed rollout', () => {
    expect(networkErrorMessage({ error: { code: 'NETWORK_PRESET_COOLDOWN', retryAfterSeconds: 601 } })).toContain(
      '11 min',
    );
  });
});
