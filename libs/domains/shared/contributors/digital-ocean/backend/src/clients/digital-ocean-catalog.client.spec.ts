import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { DIGITAL_OCEAN_TEST_TOKEN, dropletSize } from '../testing/digital-ocean.testing';

import { DigitalOceanApiClient } from './digital-ocean-api.client';
import { DigitalOceanCatalogClient } from './digital-ocean-catalog.client';

afterEach(() => jest.restoreAllMocks());

describe('DigitalOceanCatalogClient', () => {
  const catalog = new DigitalOceanCatalogClient(new DigitalOceanApiClient(DIGITAL_OCEAN_TEST_TOKEN, 1));
  const sizes = [
    dropletSize('s-1vcpu-1gb', { description: 'Basic' }),
    dropletSize('s-2vcpu-2gb', { regions: ['nyc3'] }),
    dropletSize('everywhere', { regions: undefined }),
    dropletSize('sold-out', { available: false }),
    dropletSize('old', { deprecated: true }),
  ];

  it('lists regions that take new servers', async () => {
    fakeHttp(() => ({
      data: {
        regions: [
          { slug: 'fra1', name: 'Frankfurt 1', available: true },
          { slug: 'nyc2', name: 'New York 2', available: false },
          { slug: 'xyz1', available: true },
        ],
      },
    }));

    await expect(catalog.listLocations()).resolves.toEqual([
      { id: 'fra1', name: 'Frankfurt 1' },
      { id: 'xyz1', name: 'xyz1' },
    ]);
  });

  it('lists the sizes that can be ordered, also for one region', async () => {
    fakeHttp(() => ({ data: { sizes } }));

    await expect(catalog.listServerTypes({ region: 'fra1' })).resolves.toEqual([
      {
        id: 's-1vcpu-1gb',
        name: 'S-1VCPU-1GB',
        cores: 1,
        memory: 1,
        disk: 25,
        priceMonthly: 6,
        priceHourly: 0.00893,
        currency: 'USD',
        description: 'Basic',
        architecture: 'x86',
      },
      expect.objectContaining({ id: 'everywhere', description: 'everywhere' }),
    ]);
    expect((await catalog.listServerTypes()).map(({ id }) => id)).toEqual(['s-1vcpu-1gb', 's-2vcpu-2gb', 'everywhere']);
  });

  it('asks for images of distributions', async () => {
    const requests = fakeHttp(() => ({ data: { images: [{ slug: 'debian-13-x64', distribution: 'Debian' }] } }));

    await expect(catalog.listOsImages()).resolves.toMatchObject([{ distribution: 'debian', version: '13' }]);
    expect(requests[0].config.params).toMatchObject({ type: 'distribution' });
  });

  it.each([
    ['s-1vcpu-1gb', undefined],
    ['everywhere', undefined],
    ['s-2vcpu-2gb', 'Server type not available in region'],
    ['sold-out', 'Server type not available in region'],
    ['s-99', 'Server type not found'],
  ])('checks %s', async (size, reason) => {
    fakeHttp(() => ({ data: { sizes } }));

    await expect(catalog.checkAvailability('fra1', size)).resolves.toEqual(
      reason ? { isAvailable: false, reason, availableTypes: ['s-1vcpu-1gb', 'everywhere'] } : { isAvailable: true },
    );
  });
});
