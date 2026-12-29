import {
  clearHostPortClaims,
  findHostPortClaim,
  hostPortClaimsOfOthers,
  registerHostPortClaims,
} from './network-manager-port-claims.utils';

describe('network-manager-port-claims.utils', () => {
  afterEach(() => clearHostPortClaims());

  it('returns the claims of the other modules only', async () => {
    registerHostPortClaims('interconnect', async (itemId) => [
      { protocol: 'udp', from: 51820, to: 51820, label: `Interconnect ${itemId}` },
    ]);
    registerHostPortClaims('application-store', async () => [{ protocol: 'tcp', from: 25, to: 25, label: 'mail' }]);

    expect(await hostPortClaimsOfOthers('application-store', 'item-1')).toEqual([
      { protocol: 'udp', from: 51820, to: 51820, label: 'Interconnect item-1' },
    ]);
    expect(await hostPortClaimsOfOthers('backup-manager', 'item-1')).toHaveLength(2);
  });

  it('meets ranges at their ends and keeps TCP and UDP apart', () => {
    const claims = [{ protocol: 'udp' as const, from: 10000, to: 10099, label: 'phone' }];

    expect(findHostPortClaim(claims, { protocol: 'udp', from: 10099, to: 10099 })?.label).toBe('phone');
    expect(findHostPortClaim(claims, { protocol: 'udp', from: 9000, to: 10000 })?.label).toBe('phone');
    expect(findHostPortClaim(claims, { from: 10050, to: 10050 })?.label).toBe('phone');
    expect(findHostPortClaim(claims, { protocol: 'udp', from: 10100, to: 10200 })).toBeUndefined();
    expect(findHostPortClaim(claims, { protocol: 'tcp', from: 10050, to: 10050 })).toBeUndefined();
  });

  it('refuses an invalid module key', () => {
    expect(() => registerHostPortClaims('Not Valid', async () => [])).toThrow('Invalid port claim module');
  });
});
