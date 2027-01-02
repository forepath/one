import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { HETZNER_TEST_TOKEN, hetznerServerType } from '../testing/hetzner.testing';

import { HetznerApiClient } from './hetzner-api.client';
import { HetznerCatalogClient } from './hetzner-catalog.client';

afterEach(() => jest.restoreAllMocks());

describe('HetznerCatalogClient', () => {
  const catalog = new HetznerCatalogClient(new HetznerApiClient(HETZNER_TEST_TOKEN, 1));
  const types = [
    hetznerServerType('cx23'),
    hetznerServerType('cax11', { architecture: 'arm', description: '', prices: [{ location: 'sin' }] }),
    hetznerServerType('cx11', { deprecated: true }),
  ];
  const fakeAccount = (limits: object | undefined) =>
    fakeHttp((_method, url) =>
      url.endsWith('/limits') ? (limits ? { data: limits } : { status: 404 }) : { data: { server_types: types } },
    );

  it('names locations by their city', async () => {
    fakeHttp(() => ({
      data: {
        locations: [
          { name: 'fsn1', city: 'Falkenstein', country: 'DE' },
          { name: 'abc1', city: ' ', description: 'ABC DC Park 1' },
          { name: 'xyz1' },
        ],
      },
    }));

    await expect(catalog.listLocations()).resolves.toEqual([
      { id: 'fsn1', name: 'Falkenstein', city: 'Falkenstein', country: 'DE' },
      { id: 'abc1', name: 'ABC DC Park 1' },
      { id: 'xyz1', name: 'xyz1' },
    ]);
  });

  it('lists all current types at the prices of Falkenstein', async () => {
    fakeHttp(() => ({ data: { server_types: types } }));

    await expect(catalog.listServerTypes()).resolves.toEqual([
      {
        id: 'cx23',
        name: 'CX23',
        cores: 2,
        memory: 4,
        disk: 40,
        priceMonthly: 3.99,
        priceHourly: 0.006,
        currency: 'EUR',
        description: 'CX23',
        architecture: 'x86',
      },
      expect.objectContaining({ id: 'cax11', name: 'cax11', architecture: 'arm', priceMonthly: undefined }),
    ]);
  });

  it('lists the types of a region at its prices', async () => {
    fakeHttp(() => ({ data: { server_types: types } }));

    const ofRegion = async (region: string) =>
      (await catalog.listServerTypes({ region })).map(({ id, priceMonthly }) => [id, priceMonthly]);

    await expect(ofRegion('sin')).resolves.toEqual([
      ['cx23', 6.49],
      ['cax11', undefined],
    ]);
    await expect(ofRegion('fsn1')).resolves.toEqual([['cx23', 3.99]]);
  });

  it('asks for system images that can be installed', async () => {
    const requests = fakeHttp(() => ({ data: { images: [{ name: 'debian-13', architecture: 'x86' }] } }));

    await expect(catalog.listOsImages()).resolves.toMatchObject([{ ref: 'debian-13' }]);
    expect(requests[0].config.params).toMatchObject({ type: 'system', status: 'available' });
  });

  it.each([
    ['fsn1', 'cx23', undefined],
    ['fsn1', 'cx99', 'Server type not found'],
    ['fsn1', 'cx11', 'Server type deprecated'],
    ['fsn1', 'cax11', 'Server type not available in region'],
  ])('checks %s, %s', async (region, type, reason) => {
    fakeAccount(undefined);

    await expect(catalog.checkAvailability(region, type)).resolves.toEqual(
      reason ? { isAvailable: false, reason, availableTypes: ['cx23', 'cx11'] } : { isAvailable: true },
    );
  });

  it('respects the limit of the account', async () => {
    fakeAccount({ limits: { max_servers: 5, server_count: 5 } });
    await expect(catalog.checkAvailability('fsn1', 'cx23')).resolves.toMatchObject({
      reason: 'Provider account limit reached',
    });

    fakeAccount({ limits: { max_servers: null } });
    await expect(catalog.checkAvailability('fsn1', 'cx23')).resolves.toEqual({ isAvailable: true });
  });

  it('does not hide that the API is down', async () => {
    fakeHttp((_method, url) => (url.endsWith('/limits') ? { status: 500 } : { data: { server_types: types } }));

    await expect(catalog.checkAvailability('fsn1', 'cx23')).rejects.toMatchObject({ code: 'unavailable' });
  });
});
