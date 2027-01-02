import { defaultIpsConfig, effectiveIpsConfig, normalizeAllowlist, normalizeIpsConfig } from './ips-config.utils';

describe('IDS / IPS settings', () => {
  it('starts with detection only, SSH and repeat offenders', () => {
    const config = defaultIpsConfig();

    expect(config.mode).toBe('detect');
    expect(config.protections.filter((protection) => protection.enabled).map(({ key }) => key)).toEqual([
      'sshd',
      'recidive',
    ]);
  });

  it('changes only what is given', () => {
    const result = normalizeIpsConfig({ mode: 'block', protections: [{ key: 'sshd', maxRetries: 3 }] });

    expect(result).toEqual({
      value: expect.objectContaining({
        mode: 'block',
        protections: expect.arrayContaining([
          { key: 'sshd', enabled: true, maxRetries: 3, findTime: 600, banTime: 3600 },
        ]),
      }),
    });
    expect('value' in result && result.value.protections).toHaveLength(12);
  });

  it('keeps a permanent ban time and unique allowlist entries', () => {
    expect(normalizeIpsConfig({ protections: [{ key: 'sshd', banTime: -1 }] })).toHaveProperty('value');
    expect(normalizeAllowlist(['192.0.2.1', '192.0.2.1/32', '2001:DB8::/32'])).toEqual({
      value: ['192.0.2.1/32', '2001:db8::/32'],
    });
  });

  it('applies overrides and adds the own allowlist to the one of the preset', () => {
    const preset = { ...defaultIpsConfig(), mode: 'block' as const, allowlist: ['192.0.2.0/24'] };
    const config = effectiveIpsConfig(preset, { sshd: false, dovecot: true }, ['198.51.100.1/32', '192.0.2.0/24']);

    expect(config.mode).toBe('block');
    expect(config.protections.filter(({ enabled }) => enabled).map(({ key }) => key)).toEqual(['recidive', 'dovecot']);
    expect(config.allowlist).toEqual(['192.0.2.0/24', '198.51.100.1/32']);
  });
});
