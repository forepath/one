import { offeredRegions, selectableOrderProviders, serverTypesDependOnRegion } from './order-provider.util';

describe('order-provider.util', () => {
  it('reloads server types per region for recalculated plans and regional catalogs only', () => {
    expect(serverTypesDependOnRegion({ autoRecalculatePriceDaily: true }, null)).toBe(true);
    expect(serverTypesDependOnRegion({ autoRecalculatePriceDaily: false }, { hasRegionalCatalog: true })).toBe(true);
    expect(serverTypesDependOnRegion({ autoRecalculatePriceDaily: false }, {})).toBe(false);
    expect(serverTypesDependOnRegion(null, null)).toBe(false);
  });

  it('offers only providers with credentials, in the plan order', () => {
    const plan = { orderableProviders: ['aws', 'hetzner'] };

    expect(selectableOrderProviders(plan, ['hetzner', 'vultr', 'aws'])).toEqual(['hetzner', 'aws']);
  });

  it('adds the provider of the chosen own cloud account', () => {
    expect(selectableOrderProviders({ orderableProviders: ['hetzner'] }, ['hetzner', 'vultr'], 'vultr')).toEqual([
      'hetzner',
      'vultr',
    ]);
  });

  it('keeps every provider when an own cloud account is required or the API does not report credentials', () => {
    expect(
      selectableOrderProviders({ orderableProviders: [], customerCloudAccountMode: 'required' }, ['hetzner']),
    ).toEqual(['hetzner']);
    expect(selectableOrderProviders({}, ['hetzner'])).toEqual(['hetzner']);
  });

  it('offers only regions of the provider account, or all while they are unknown', () => {
    expect(offeredRegions(['af-south-1', 'eu-central-1'], ['eu-central-1', 'eu-west-1'])).toEqual(['eu-central-1']);
    expect(offeredRegions(['fsn1', 'nbg1'], [])).toEqual(['fsn1', 'nbg1']);
  });
});
