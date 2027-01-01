import { buildCatalogUrl, buildOrderUrl } from './portal-links';

describe('buildCatalogUrl', () => {
  it('opens the plan catalog with a service type', () => {
    expect(buildCatalogUrl('https://portal.spirde.com/de', 'domain')).toBe(
      'https://portal.spirde.com/de/orders/subscriptions?order=true&serviceType=domain',
    );
  });
});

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
