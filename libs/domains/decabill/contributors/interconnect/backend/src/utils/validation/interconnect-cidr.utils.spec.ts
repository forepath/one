import {
  bigIntToAddress,
  addressToBigInt,
  cidrRange,
  cidrsOverlap,
  cidrContains,
  reservedRangeOf,
} from './interconnect-cidr.utils';
describe('interconnect-cidr.utils', () => {
  describe('address arithmetic', () => {
    it('converts addresses both ways (RFC 5952 for IPv6)', () => {
      expect(bigIntToAddress(addressToBigInt('10.200.0.1')!.value, 'ipv4')).toBe('10.200.0.1');
      expect(bigIntToAddress(addressToBigInt('2001:DB8:0:0:0:0:0:1')!.value, 'ipv6')).toBe('2001:db8::1');
      expect(bigIntToAddress(addressToBigInt('fd00:0:0:1::')!.value, 'ipv6')).toBe('fd00:0:0:1::');
      expect(bigIntToAddress(addressToBigInt('1:0:1:0:1:0:1:0')!.value, 'ipv6')).toBe('1:0:1:0:1:0:1:0');
      expect(bigIntToAddress(BigInt(0), 'ipv6')).toBe('::');
      expect(addressToBigInt('nope')).toBeNull();
    });

    it('computes ranges, overlap and containment', () => {
      expect(cidrRange('10.200.3.7/24')?.cidr).toBe('10.200.3.0/24');
      expect(cidrRange('10.0.0.1')?.prefixLength).toBe(32);
      expect(cidrRange('bad')).toBeNull();
      expect(cidrsOverlap('10.0.0.0/8', '10.200.0.0/16')).toBe(true);
      expect(cidrsOverlap('10.0.0.0/16', '10.1.0.0/16')).toBe(false);
      expect(cidrsOverlap('10.0.0.0/8', 'fd00::/8')).toBe(false);
      expect(cidrContains('10.0.0.0/16', '10.0.0.3')).toBe(true);
      expect(cidrContains('10.0.0.0/24', '10.0.0.0/16')).toBe(false);
      expect(cidrContains('fd12:3456:789a::/48', 'fd12:3456:789a:1::/64')).toBe(true);
    });
  });

  it('flags loopback, link-local, multicast and the default route', () => {
    expect(reservedRangeOf('127.0.0.0/8')).toBe('loopback');
    expect(reservedRangeOf('169.254.1.0/24')).toBe('link-local');
    expect(reservedRangeOf('224.0.0.0/24')).toBe('multicast');
    expect(reservedRangeOf('fe80::/64')).toBe('link-local');
    expect(reservedRangeOf('10.0.0.0/8')).toBeNull();
    expect(reservedRangeOf('100.64.0.0/10')).toBeNull();
  });
});
