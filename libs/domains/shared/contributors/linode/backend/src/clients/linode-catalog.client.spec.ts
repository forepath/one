import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { LINODE_TEST_TOKEN, LINODE_TEST_TYPES } from '../testing/linode.testing';

import { LinodeApiClient } from './linode-api.client';
import { LinodeCatalogClient } from './linode-catalog.client';

afterEach(() => jest.restoreAllMocks());

describe('LinodeCatalogClient', () => {
  const catalog = new LinodeCatalogClient(new LinodeApiClient(LINODE_TEST_TOKEN));

  it('uses regional prices and drops unavailable types', async () => {
    fakeHttp((_method, url) =>
      url.endsWith('/availability')
        ? { data: [{ plan: 'g6-standard-1', available: false }] }
        : { data: { data: LINODE_TEST_TYPES, pages: 1 } },
    );

    expect(await catalog.listServerTypes({ region: 'br-gru' })).toEqual([
      expect.objectContaining({ id: 'g6-nanode-1', priceMonthly: 7, disk: 25 }),
    ]);
    await expect(catalog.checkAvailability('br-gru', 'g6-standard-1')).resolves.toMatchObject({ isAvailable: false });
    await expect(catalog.checkAvailability('br-gru', 'g6-nanode-1')).resolves.toEqual({ isAvailable: true });
  });

  it('keeps only cloud-init images without a Kubernetes suffix', async () => {
    const image = (id: string, extra = {}) => ({
      id,
      label: id,
      deprecated: false,
      capabilities: ['cloud-init'],
      ...extra,
    });

    fakeHttp(() => ({
      data: {
        data: [
          image('linode/ubuntu24.04'),
          image('linode/centos-stream9'),
          image('linode/debian13-kube-v1.37.1'),
          image('linode/ubuntu20.04', { deprecated: true }),
          image('linode/slackware15.0'),
          image('linode/debian12', { capabilities: [] }),
        ],
      },
    }));

    expect((await catalog.listOsImages()).map((os) => `${os.distribution}-${os.version}`)).toEqual([
      'ubuntu-24.04',
      'centos-stream-9',
    ]);
  });

  it('lists working regions that support user data', async () => {
    const region = (id: string, extra = {}) => ({
      id,
      label: 'Frankfurt, DE',
      country: 'de',
      status: 'ok',
      site_type: 'core',
      capabilities: ['Linodes', 'Metadata'],
      ...extra,
    });

    fakeHttp(() => ({
      data: {
        data: [
          region('eu-central'),
          region('down', { status: 'outage' }),
          region('edge', { site_type: 'distributed' }),
          region('old', { capabilities: ['Linodes'] }),
        ],
      },
    }));

    await expect(catalog.listLocations()).resolves.toEqual([
      { id: 'eu-central', name: 'Frankfurt, DE', city: 'Frankfurt', country: 'DE' },
    ]);
  });

  it('uses the general price without a region and leaves unknown prices open', async () => {
    const requests = fakeHttp(() => ({ data: { data: LINODE_TEST_TYPES } }));
    const types = await catalog.listServerTypes();

    expect(types.map(({ id, priceMonthly, memory }) => [id, priceMonthly, memory])).toEqual([
      ['g6-nanode-1', 5, 1],
      ['g6-standard-1', undefined, 2],
    ]);
    expect(requests).toHaveLength(1);
  });

  it('knows no graphics card types and checks ids before it asks', async () => {
    const requests = fakeHttp((_method, url) => ({
      data: url.endsWith('/availability') ? [] : { data: LINODE_TEST_TYPES },
    }));

    await expect(catalog.checkAvailability('eu-central', 'g1-gpu-1')).resolves.toEqual({
      isAvailable: false,
      reason: 'Server type not found',
      availableTypes: ['g6-nanode-1', 'g6-standard-1'],
    });
    requests.length = 0;
    await expect(catalog.checkAvailability('eu-central', '../x')).rejects.toThrow('Invalid server type');
    expect(requests).toHaveLength(0);
    await expect(catalog.listServerTypes({ region: '../x' })).rejects.toThrow('Invalid region');
  });
});
