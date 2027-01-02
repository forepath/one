import { NETWORK_QUICK_SEARCH } from './network-manager.quick-search';

describe('quick search of Network', () => {
  it('finds own and provided presets on their pages, with the permission of their lists', () => {
    expect(NETWORK_QUICK_SEARCH.map(({ type }) => type)).toEqual(
      expect.arrayContaining(['network-manager.firewall-preset', 'network-manager.ips-preset']),
    );
    expect(new Set(NETWORK_QUICK_SEARCH.map(({ page }) => page))).toEqual(new Set(['firewall-presets', 'ips-presets']));
    expect(new Set(NETWORK_QUICK_SEARCH.flatMap(({ scopes }) => scopes))).toEqual(
      new Set(['network:read', 'network:admin']),
    );
  });
});
