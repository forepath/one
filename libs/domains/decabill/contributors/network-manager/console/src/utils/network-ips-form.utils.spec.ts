import { IPS_STATE } from '../testing/network-presets.testing';

import {
  allowlistValues,
  ipsForm,
  ipsSettings,
  isAllowlistValid,
  isIpsFormValid,
  newProtection,
} from './network-ips-form.utils';

describe('IDS / IPS form', () => {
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

  it('leaves empty rows out of the allowlist', () => {
    const allowlist = [{ value: ' 192.0.2.1 ' }, { value: ' ' }];

    expect(isAllowlistValid({ allowlist })).toBe(true);
    expect(allowlistValues({ allowlist })).toEqual(['192.0.2.1']);
  });
});
