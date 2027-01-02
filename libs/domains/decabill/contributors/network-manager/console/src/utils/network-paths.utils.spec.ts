import { addonPath, servicePath } from './network-paths.utils';

describe('paths of the network API', () => {
  const ref = { subscriptionId: 's/1', itemId: 'i', adminMode: false };

  it('differ between the customer and the administration', () => {
    expect(servicePath('/api', ref)).toBe('/api/subscriptions/s%2F1/items/i/network-manager');
    expect(servicePath('/api', { ...ref, adminMode: true })).toBe(
      '/api/admin/billing/subscriptions/s%2F1/items/i/network-manager',
    );
    expect(addonPath('/api', false)).toBe('/api/contributor/addon/network-manager');
    expect(addonPath('/api', true)).toBe('/api/admin/billing/contributor/addon/network-manager');
  });
});
