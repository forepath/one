import { findPortClaim } from './port-claims.utils';

describe('findPortClaim', () => {
  const claims = [{ protocol: 'udp' as const, from: 10000, to: 10099, label: 'phone' }];

  it('includes both ends of a range', () => {
    expect(findPortClaim(claims, { protocol: 'udp', from: 10099, to: 10099 })?.label).toBe('phone');
    expect(findPortClaim(claims, { protocol: 'udp', from: 9000, to: 10000 })?.label).toBe('phone');
    expect(findPortClaim(claims, { protocol: 'udp', from: 10100, to: 10200 })).toBeNull();
  });

  it('keeps TCP and UDP apart', () => {
    expect(findPortClaim(claims, { protocol: 'tcp', from: 10050, to: 10050 })).toBeNull();
  });

  it('reads a missing protocol as both', () => {
    expect(findPortClaim(claims, { from: 10050, to: 10050 })?.label).toBe('phone');
    expect(findPortClaim([{ from: 53, to: 53, label: 'dns' }], { protocol: 'tcp', from: 53, to: 53 })?.label).toBe(
      'dns',
    );
  });
});
