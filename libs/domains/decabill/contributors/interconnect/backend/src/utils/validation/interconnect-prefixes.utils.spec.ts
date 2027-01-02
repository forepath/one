import { value, fails } from '../../testing/interconnect-validation.testing';

import { overlappingPrefix } from './interconnect-cidr.utils';
import {
  validateOverlayCidr,
  findOverlayConflicts,
  validateAnnouncedPrefix,
  normalizePeeringPrefixes,
  isPrivatePeeringPrefix,
} from './interconnect-prefixes.utils';
describe('interconnect-prefixes.utils', () => {
  it('validates overlay networks', () => {
    expect(value(validateOverlayCidr('10.200.3.0/24')).cidr).toBe('10.200.3.0/24');
    expect(value(validateOverlayCidr('100.64.10.0/24')).cidr).toBe('100.64.10.0/24');
    expect(value(validateOverlayCidr('fd12:3456:789a:1::/64', 'ipv6')).cidr).toBe('fd12:3456:789a:1::/64');
    expect(fails(validateOverlayCidr('10.200.3.1/24'))).toBe(true);
    expect(fails(validateOverlayCidr('10.0.0.0/8'))).toBe(true);
    expect(fails(validateOverlayCidr('10.0.0.0/30'))).toBe(true);
    expect(fails(validateOverlayCidr('0.0.0.0/0'))).toBe(true);
    expect(fails(validateOverlayCidr('127.1.0.0/16'))).toBe(true);
    expect(fails(validateOverlayCidr('fd00::/64'))).toBe(true);
    expect(fails(validateOverlayCidr('10.0.0.0/24; rm -rf /'))).toBe(true);
  });

  it('finds conflicts with host addresses, routes, underlay and other networks', () => {
    const conflicts = findOverlayConflicts('10.0.0.0/24', {
      hostAddresses: [{ cidr: '10.0.0.2/32', ref: 'enp7s0' }],
      hostRoutes: [{ cidr: 'default' }, { cidr: '0.0.0.0/0' }, { cidr: '10.0.0.0/16', ref: 'enp7s0' }],
      underlayAddresses: ['10.0.0.3'],
      networks: [
        { id: 'n1', cidr: '10.0.0.128/25' },
        { id: 'self', cidr: '10.0.0.0/24' },
        { id: 'v6', cidr: null },
      ],
      excludeNetworkId: 'self',
    });

    expect(conflicts.map((conflict) => conflict.kind)).toEqual(['host_address', 'host_route', 'underlay', 'network']);
    expect(findOverlayConflicts('100.64.0.0/24', { underlayAddresses: ['100.64.0.5'] })).toHaveLength(1);
    expect(findOverlayConflicts('100.64.0.0/24', { underlayAddresses: ['203.0.113.10'] })).toHaveLength(0);
  });

  describe('announced prefixes and peering prefixes', () => {
    it('rejects default routes, reserved ranges and overlay overlaps', () => {
      expect(value(validateAnnouncedPrefix('10.30.0.0/24')).cidr).toBe('10.30.0.0/24');
      expect(fails(validateAnnouncedPrefix('0.0.0.0/0'))).toBe(true);
      expect(fails(validateAnnouncedPrefix('::/0'))).toBe(true);
      expect(fails(validateAnnouncedPrefix('224.1.0.0/16'))).toBe(true);
      expect(fails(validateAnnouncedPrefix('10.30.0.1/24'))).toBe(true);
      expect(fails(validateAnnouncedPrefix('10.200.0.0/16', { overlayCidrs: ['10.200.3.0/24'] }))).toBe(true);
    });

    it('normalizes peering prefixes inside the network', () => {
      expect(
        value(
          normalizePeeringPrefixes(['10.200.3.0/24', '10.200.3.0/24', '10.30.0.0/25'], {
            within: ['10.200.3.0/24', '10.30.0.0/24'],
          }),
        ),
      ).toEqual(['10.200.3.0/24', '10.30.0.0/25']);
      expect(fails(normalizePeeringPrefixes(['10.99.0.0/24'], { within: ['10.200.3.0/24'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes('10.0.0.0/8', { within: [] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(['0.0.0.0/0'], { within: ['0.0.0.0/0'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(new Array(33).fill('10.0.0.0/24'), { within: ['10.0.0.0/8'] }))).toBe(true);
      // Private address space only (RFC 1918, RFC 6598, ULA), at least /8 (IPv4) and /32 (IPv6).
      expect(fails(normalizePeeringPrefixes(['8.8.8.0/24'], { within: ['8.8.8.0/24'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(['0.0.0.0/1'], { within: ['0.0.0.0/1'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(['2001:db8::/48'], { within: ['2001:db8::/32'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(['fc00::/7'], { within: ['fc00::/7'] }))).toBe(true);
      expect(
        value(
          normalizePeeringPrefixes(['172.16.4.0/24', '100.64.1.0/24', '192.168.0.0/16', 'fd12:3456::/32'], {
            within: ['172.16.0.0/12', '100.64.0.0/10', '192.168.0.0/16', 'fd00::/8'],
          }),
        ),
      ).toEqual(['172.16.4.0/24', '100.64.1.0/24', '192.168.0.0/16', 'fd12:3456::/32']);
      expect(isPrivatePeeringPrefix('172.32.0.0/24')).toBe(false);
      expect(overlappingPrefix('10.0.0.0/24', ['192.168.0.0/16', '10.0.0.5/32'])).toBe('10.0.0.5/32');
      expect(overlappingPrefix('10.1.0.0/24', ['10.0.0.5/32'])).toBeNull();
    });
  });
});
