import { detectOutput } from './__fixtures__/network-detect.fixtures';
import {
  builtinIpsRanges,
  defaultIpsConfig,
  effectiveIpsConfig,
  normalizeAllowlist,
  normalizeBlockAddress,
  normalizeIpsConfig,
  protectedIpsRange,
} from './network-ips-config.utils';
import { parseNetworkHostState } from './network-manager-overview.utils';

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

  it.each([
    [{ mode: 'off' }],
    [{ protections: 'x' }],
    [{ protections: [{ key: 'telnet' }] }],
    [{ protections: [{ key: 'sshd' }, { key: 'sshd' }] }],
    [{ protections: [{ key: 'sshd', maxRetries: 0 }] }],
    [{ protections: [{ key: 'sshd', findTime: 5 }] }],
    [{ protections: [{ key: 'sshd', banTime: -2 }] }],
    [{ protections: [{ key: 'sshd', banTime: '3600\nenabled = false' }] }],
    [{ allowlist: ['0.0.0.0/0'] }],
    [{ allowlist: ['10.0.0.1/8'] }],
    [{ allowlist: ['example.com'] }],
  ])('rejects %j', (input) => {
    expect(normalizeIpsConfig(input)).toEqual({ error: expect.any(String) });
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

describe('addresses that are never blocked', () => {
  const addr = JSON.stringify([
    { ifname: 'lo', addr_info: [{ family: 'inet', local: '127.0.0.1', prefixlen: 8, scope: 'host' }] },
    {
      ifname: 'eth0',
      addr_info: [
        { family: 'inet', local: '203.0.113.10', prefixlen: 24, scope: 'global' },
        { family: 'inet6', local: '2001:db8:1::1', prefixlen: 64, scope: 'global' },
      ],
    },
    { ifname: 'docker0', addr_info: [{ family: 'inet', local: '172.17.0.1', prefixlen: 16, scope: 'global' }] },
    { ifname: 'dic-abc', addr_info: [{ family: 'inet', local: '10.99.0.2', prefixlen: 24, scope: 'global' }] },
  ]);
  const route4 = JSON.stringify([
    { dst: 'default', gateway: '203.0.113.1', dev: 'eth0' },
    { dst: '10.77.0.0/16', dev: 'dic-abc' },
    { dst: '203.0.113.0/24', dev: 'eth0', scope: 'link' },
  ]);
  const state = parseNetworkHostState(detectOutput({ addr, route4, route6: '[]' }));
  const ranges = builtinIpsRanges(state, ['198.51.100.7', '2001:db8:ffff::7']);
  const values = ranges.map((range) => range.value);

  it('contains Decabill, the server, its gateway, Interconnect and container networks', () => {
    expect(ranges).toEqual(
      expect.arrayContaining([
        { value: '127.0.0.0/8', reason: 'local' },
        { value: 'fe80::/10', reason: 'local' },
        { value: '198.51.100.7/32', reason: 'decabill' },
        { value: '2001:db8:ffff::7/128', reason: 'decabill' },
        { value: '203.0.113.10/32', reason: 'server' },
        { value: '2001:db8:1::1/128', reason: 'server' },
        { value: '203.0.113.1/32', reason: 'gateway' },
        { value: '172.17.0.0/16', reason: 'containers' },
        { value: '10.99.0.0/24', reason: 'interconnect' },
        { value: '10.77.0.0/16', reason: 'interconnect' },
      ]),
    );
  });

  it('leaves the neighbours in the public network blockable', () => {
    expect(values).not.toContain('203.0.113.0/24');
    expect(protectedIpsRange('203.0.113.77', values)).toBeNull();
    expect(protectedIpsRange('203.0.113.1', values)).toBe('203.0.113.1/32');
    expect(protectedIpsRange('10.77.3.4', values)).toBe('10.77.0.0/16');
    expect(protectedIpsRange('2001:db8:ffff::7', values)).toBe('2001:db8:ffff::7/128');
  });

  it('blocks single addresses only, in their canonical form', () => {
    expect(normalizeBlockAddress(' 192.0.2.1 ')).toEqual({ value: '192.0.2.1' });
    expect(normalizeBlockAddress('2001:DB8:0:0::1')).toEqual({ value: '2001:db8::1' });
    expect(normalizeBlockAddress('192.0.2.0/24')).toHaveProperty('error');
    expect(normalizeBlockAddress('::ffff:192.0.2.1')).toHaveProperty('error');
    expect(normalizeBlockAddress('fe80::1%eth0')).toHaveProperty('error');
    expect(normalizeBlockAddress('1.1.1.1; reboot')).toHaveProperty('error');
  });

  it.each([
    ['203.0.113.7', '203.0.113.7'],
    [' 2001:DB8:0:0::00A1 ', '2001:db8::a1'],
    ['2001:db8:1:2:3:4:203.0.113.7', '2001:db8:1:2:3:4:cb00:7107'],
  ])('rebuilds the address %s from its numbers', (raw, expected) => {
    expect(normalizeBlockAddress(raw)).toEqual({ value: expected });
  });

  it.each([
    'fe80::1%$(id)',
    '203.0.113.7;id',
    '203.0.113.7\nid',
    '::1`id`',
    '203.0.113.0/24',
    '::ffff:203.0.113.7',
    '',
    null,
  ])('never passes on text of the caller (%s)', (raw) => {
    expect(normalizeBlockAddress(raw)).toHaveProperty('error');
  });
});
