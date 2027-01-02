import { NETWORK_IPS_PROTECTION_KEYS } from '../constants/network-presets.constants';
import { IPS_STATE } from '../testing/network-presets.testing';

import {
  durationLabel,
  ipsForeignText,
  ipsMoreBlockedText,
  ipsProtectionLabel,
  ipsProtectionState,
} from './network-ips.labels';

describe('IDS / IPS labels', () => {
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

  it('say whether a protection has an effect', () => {
    const [protection] = IPS_STATE.protections;

    expect(ipsProtectionState({ ...protection, enabled: false }).label).toBe('Off');
    expect(ipsProtectionState({ ...protection, enabled: true, available: false }).tone).toBe('warning');
    expect(ipsProtectionState({ ...protection, enabled: true, available: true }).label).toBe('Active');
  });

  it('name foreign rules and how many addresses are left out', () => {
    expect(ipsForeignText(['postfix-own', 'web'])).toContain('postfix-own, web');
    expect(ipsMoreBlockedText(100, 250)).toBe('100 of 250 blocked addresses are listed.');
  });
});
