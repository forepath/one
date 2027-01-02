import {
  DATAFOREST_TEST_TOKEN,
  fakeDataforest,
  TEST_DEBIAN,
  TEST_REGION,
  testModel,
} from '../testing/dataforest.testing';

import { DataforestApiClient } from './dataforest-api.client';
import { DataforestCatalogClient } from './dataforest-catalog.client';

afterEach(() => jest.restoreAllMocks());

describe('DataforestCatalogClient', () => {
  const catalog = new DataforestCatalogClient(new DataforestApiClient(DATAFOREST_TEST_TOKEN));

  it('lists active regions', async () => {
    const requests = fakeDataforest();

    await expect(catalog.listLocations()).resolves.toEqual([
      { id: 'fra01', name: 'Frankfurt 1', city: 'Frankfurt', country: 'DE' },
    ]);
    expect(requests[0].config).toMatchObject({
      maxRedirects: 0,
      headers: { Authorization: `Bearer ${DATAFOREST_TEST_TOKEN}` },
    });
  });

  it('lists server types without GPU at net prices including the IPv4 address', async () => {
    fakeDataforest();

    const types = await catalog.listServerTypes({ region: 'fra01' });

    expect(types.map(({ id }) => id)).toEqual(['entry-c1-m2-s20', 'basic-c8-m16-s240']);
    expect(types[0]).toMatchObject({
      cores: 1,
      memory: 2,
      disk: 20,
      priceMonthly: 3.5672,
      priceHourly: 0.005715,
      currency: 'EUR',
    });
    await expect(catalog.listServerTypes()).resolves.toEqual(types);
  });

  it('names no price when the address price is missing', async () => {
    fakeDataforest((request) =>
      request === 'GET /regions/fra01'
        ? {
            data: {
              data: {
                ...TEST_REGION,
                lines: [{ slug: 'entry', models: [testModel('a', { max_ipv4_price_per_month: undefined })] }],
              },
            },
          }
        : undefined,
    );

    expect((await catalog.listServerTypes({ region: 'fra01' }))[0].priceMonthly).toBeUndefined();
  });

  it('maps Linux images that take keys and user data', async () => {
    fakeDataforest();

    expect((await catalog.listOsImages()).map((os) => [os.distribution, os.version, os.ref])).toEqual([
      ['debian', '13', TEST_DEBIAN],
      ['ubuntu', '26.04', 'images/ubuntu/versions/ubuntu-v2604'],
      ['alma', '9', 'images/alma-linux/versions/alma-9'],
    ]);
  });

  it('checks the stock of server types and addresses', async () => {
    let ipv4 = 'available';
    const requests = fakeDataforest((request) =>
      request === 'GET /regions/fra01'
        ? { data: { data: { ...TEST_REGION, ipv4: { capacity_status: ipv4 } } } }
        : undefined,
    );

    await expect(catalog.checkAvailability('fra01', 'entry-c1-m2-s20')).resolves.toEqual({ isAvailable: true });
    expect(requests[0].config.params).toMatchObject({ check_availability: 'true' });
    await expect(catalog.checkAvailability('fra01', 'basic-c8-m16-s240')).resolves.toEqual({
      isAvailable: false,
      reason: 'Server type not available in region',
      availableTypes: ['entry-c1-m2-s20'],
    });
    await expect(catalog.checkAvailability('fra01', 'nope')).resolves.toMatchObject({
      reason: 'Server type not found',
    });
    ipv4 = 'insufficient';
    await expect(catalog.checkAvailability('fra01', 'entry-c1-m2-s20')).resolves.toMatchObject({
      isAvailable: false,
      reason: 'No public IPv4 address available in region',
    });
  });

  it('reads all pages of the regions', async () => {
    const requests = fakeDataforest((request, { params }) => {
      if (request !== 'GET /regions') return undefined;

      return { data: { data: [{ slug: `fra0${params.page}` }], meta: { total_pages: 2 } } };
    });

    expect((await catalog.listLocations()).map(({ id, name }) => [id, name])).toEqual([
      ['fra01', 'fra01'],
      ['fra02', 'fra02'],
    ]);
    expect(requests.map(({ config }) => config.params)).toEqual([
      { page: 1, limit: 50 },
      { page: 2, limit: 50 },
    ]);
  });

  it('tells a used up limit of the team from missing stock', async () => {
    const capacity = { capacity_status: 'insufficient', capacity_reason: 'ERR_QUOTA_EXCEEDED' };

    fakeDataforest((request) =>
      request === 'GET /regions/fra01'
        ? { data: { data: { ...TEST_REGION, lines: [{ slug: 'entry', models: [testModel('a', { capacity })] }] } } }
        : undefined,
    );

    await expect(catalog.checkAvailability('fra01', 'a')).resolves.toEqual({
      isAvailable: false,
      reason: 'The limit of the dataforest team is reached',
      availableTypes: [],
    });
  });

  it('reads one region, whatever name the answer has', async () => {
    fakeDataforest(() => ({ data: { data: { slug: 'other' } } }));
    await expect(catalog.fetchRegion('fra01')).resolves.toEqual({ slug: 'fra01' });
    fakeDataforest(() => ({ data: {} }));
    await expect(catalog.fetchRegion('fra01')).rejects.toThrow('returned no region');
    await expect(catalog.fetchRegion('../team')).rejects.toThrow('Invalid region');
  });
});
