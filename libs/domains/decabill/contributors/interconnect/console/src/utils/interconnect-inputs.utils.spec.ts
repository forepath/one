import {
  isPrivatePeeringPrefix,
  looksLikeAddress,
  looksLikeCidr,
  looksLikePortRange,
  parsePrefixes,
} from './interconnect-inputs.utils';

describe('inputs', () => {
  it('checks the shape of networks, addresses and port ranges', () => {
    expect(looksLikeCidr('10.200.0.0/16')).toBe(true);
    expect(looksLikeCidr('fd00::/48')).toBe(true);
    expect(looksLikeCidr('10.200.0.0')).toBe(false);
    expect(looksLikeCidr('300.1.1.1/24')).toBe(false);
    expect(looksLikeCidr('10.0.0.0/33')).toBe(false);
    expect(looksLikeCidr('10.0.0.0/8; rm -rf /')).toBe(false);
    expect(looksLikeAddress('192.0.2.1')).toBe(true);
    expect(looksLikeAddress('2001:db8::1')).toBe(true);
    expect(looksLikeAddress('example.com')).toBe(false);
    expect(looksLikePortRange('')).toBe(true);
    expect(looksLikePortRange('443')).toBe(true);
    expect(looksLikePortRange('8000-8100')).toBe(true);
    expect(looksLikePortRange('8100-8000')).toBe(false);
    expect(looksLikePortRange('0')).toBe(false);
    expect(looksLikePortRange('70000')).toBe(false);
  });

  it('parses prefix lists', () => {
    expect(parsePrefixes(' 10.0.0.0/16,10.1.0.0/16\n10.0.0.0/16 ;fd00::/48 ')).toEqual([
      '10.0.0.0/16',
      '10.1.0.0/16',
      'fd00::/48',
    ]);
    expect(parsePrefixes('')).toEqual([]);
  });

  it('accepts only private peering prefixes of at least /8 (IPv4) or /32 (IPv6)', () => {
    for (const ok of [
      '10.0.0.0/8',
      '10.200.1.0/24',
      '172.31.0.0/16',
      '192.168.10.0/24',
      '100.64.0.0/10',
      'fd12::/48',
    ]) {
      expect(isPrivatePeeringPrefix(ok)).toBe(true);
    }

    for (const bad of [
      '8.8.8.0/24',
      '0.0.0.0/1',
      '172.32.0.0/16',
      '100.128.0.0/16',
      '10.0.0.0/7',
      '192.168.0.0/15',
      '2001:db8::/48',
      'fc00::/7',
      '::/0',
      'not a prefix',
    ]) {
      expect(isPrivatePeeringPrefix(bad)).toBe(false);
    }
  });
});
