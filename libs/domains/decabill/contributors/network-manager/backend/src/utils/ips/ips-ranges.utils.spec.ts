import { detectOutput } from '../../testing/network-detect.testing';
import { parseNetworkHostState } from '../detect/host-state.utils';

import { builtinIpsRanges, normalizeBlockAddress, protectedIpsRange } from './ips-ranges.utils';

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
});
