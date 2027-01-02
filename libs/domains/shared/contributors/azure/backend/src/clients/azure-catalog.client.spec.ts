import { clearPublicPriceCache } from '@forepath/shared/backend/util-cloud-providers';
import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { AZURE_TEST_CREDENTIALS, azureSku, fakeAzure } from '../testing/azure.testing';

import { AzureApiClient } from './azure-api.client';
import { AzureCatalogClient } from './azure-catalog.client';

beforeEach(() => clearPublicPriceCache());
afterEach(() => jest.restoreAllMocks());

describe('AzureCatalogClient', () => {
  const catalog = new AzureCatalogClient(new AzureApiClient(AZURE_TEST_CREDENTIALS, 1));

  it('lists physical regions', async () => {
    fakeAzure(() => ({
      data: {
        value: [
          {
            name: 'westeurope',
            displayName: 'West Europe',
            metadata: { regionType: 'Physical', physicalLocation: 'Netherlands' },
          },
          { name: 'uksouth', displayName: 'UK South', metadata: { regionType: 'Physical' } },
          { name: 'europe', displayName: 'Europe', metadata: { regionType: 'Logical' } },
        ],
      },
    }));

    await expect(catalog.listLocations()).resolves.toEqual([
      { id: 'westeurope', name: 'West Europe', city: 'Netherlands' },
      { id: 'uksouth', name: 'UK South', city: undefined },
    ]);
  });

  it('prices sizes with disk tier and address, ignoring Windows, spot and future prices', async () => {
    fakeAzure((_method, _url, config) => {
      const filter = String(config.params?.['$filter']);
      const machine = (retailPrice: number, extra = {}) => ({
        armSkuName: 'Standard_B2s',
        skuName: 'B2s',
        meterName: 'B2s',
        productName: 'Virtual Machines BS Series',
        unitOfMeasure: '1 Hour',
        retailPrice,
        effectiveStartDate: '2025-10-01T00:00:00Z',
        ...extra,
      });

      if (filter.includes("'Storage'")) return { data: { Items: [{ meterName: 'E6 LRS Disk', retailPrice: 4 }] } };

      if (filter.includes("'Virtual Network'")) {
        return { data: { Items: [{ meterName: 'Standard IPv4 Static Public IP', retailPrice: 0.004 }] } };
      }

      return {
        data: {
          Items: [
            machine(0.04),
            machine(0.05, { productName: 'Virtual Machines BS Series Windows' }),
            machine(0.01, { skuName: 'B2s Spot' }),
            machine(9, { effectiveStartDate: '2099-01-01T00:00:00Z' }),
          ],
        },
      };
    });

    const types = await catalog.listServerTypes({ region: 'westeurope', diskSizeGb: 40 });

    // 0.04 x 730 + 4 + 0.004 x 730
    expect(types.find((type) => type.id === 'Standard_B2s')).toMatchObject({ priceMonthly: 36.12, currency: 'EUR' });
    expect(types.find((type) => type.id === 'Standard_B2ps_v2')?.priceMonthly).toBeUndefined();
  });

  it('reads all pages of the price list without sending the token there', async () => {
    const requests = fakeAzure((_method, _url, config) => {
      if (!String(config.params?.['$filter']).includes("'Virtual Machines'")) return { data: { Items: [] } };

      return { data: { Items: [], NextPageLink: config.params?.['$skip'] === 0 ? 'next' : null } };
    });
    const [type] = await catalog.listServerTypes({ region: 'westeurope' });
    const prices = requests.filter(({ url }) => url.startsWith('https://prices.azure.com/'));
    const machines = prices.filter(({ config }) => config.params.$filter.includes("'Virtual Machines'"));

    expect(machines.map(({ config }) => config.params.$skip)).toEqual([0, 1000]);
    expect(prices).toHaveLength(4);
    expect(prices.every(({ config }) => !config.headers?.['Authorization'])).toBe(true);
    expect(type).not.toHaveProperty('priceMonthly');
  });

  it('offers every image for both architectures', async () => {
    await expect(catalog.listOsImages()).resolves.toContainEqual({
      distribution: 'debian',
      version: '13',
      ref: 'debian-13',
      label: 'Debian 13',
      architectures: ['x86', 'arm'],
    });
  });

  it('tells missing sizes from sizes that are blocked for the subscription', async () => {
    fakeHttp((_method, url) =>
      url.endsWith('/token')
        ? { data: { access_token: 't' } }
        : {
            data: {
              value: [
                azureSku('Standard_B2s', { restrictions: [{ type: 'Zone' }] }),
                azureSku('Standard_B4s', { restrictions: [{ type: 'Location' }] }),
                azureSku('Disk', { resourceType: 'disks' }),
              ],
            },
          },
    );

    await expect(catalog.checkAvailability('westeurope', 'Standard_B2s')).resolves.toEqual({ isAvailable: true });
    await expect(catalog.checkAvailability('westeurope', 'Standard_B4s')).resolves.toEqual({
      isAvailable: false,
      reason: 'Server type not available for this subscription',
    });
    await expect(catalog.checkAvailability('westeurope', 'Disk')).resolves.toEqual({
      isAvailable: false,
      reason: 'Server type not available in region',
    });
  });

  it('never puts an unchecked region or size into a request', async () => {
    const requests = fakeAzure();

    await expect(catalog.listSkus("x' or 1 eq 1")).rejects.toThrow('Invalid region');
    await expect(catalog.checkAvailability('westeurope', '../x')).rejects.toThrow('Invalid server type');
    expect(requests).toHaveLength(0);
  });
});
