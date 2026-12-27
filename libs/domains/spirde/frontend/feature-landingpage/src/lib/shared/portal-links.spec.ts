import { buildOrderUrl } from './portal-links';

describe('buildOrderUrl', () => {
  it('opens the order page without a selection', () => {
    expect(buildOrderUrl('https://portal.spirde.com/de')).toBe(
      'https://portal.spirde.com/de/orders/subscriptions?order=true',
    );
  });

  it('carries only what was chosen, encoded', () => {
    const url = new URL(
      buildOrderUrl('https://portal.spirde.com', {
        planId: 'plan&1',
        provider: 'hetzner',
        region: null,
        serverType: 'cx23',
        osImage: 'debian-13',
        addonIds: ['a', 'b'],
      }),
    );

    expect(Object.fromEntries(url.searchParams)).toEqual({
      order: 'true',
      plan: 'plan&1',
      provider: 'hetzner',
      serverType: 'cx23',
      osImage: 'debian-13',
      addons: 'a,b',
    });
  });
});
