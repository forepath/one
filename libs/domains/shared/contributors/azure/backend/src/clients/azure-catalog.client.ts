import {
  cachedPublicPrices,
  type CloudAvailability,
  CloudHttp,
  type CloudLocation,
  type CloudOsImage,
  type CloudServerType,
  type CloudServerTypeQuery,
  HOURS_PER_MONTH,
  normalizeDiskSizeGb,
  requirePattern,
  roundPrice,
} from '@forepath/shared/backend/util-cloud-providers';

import { IMAGES } from '../constants/azure-images.constants';
import { API, DEFAULT_REGION, MAX_PRICE_PAGES, REGION_ID, VM_SIZE } from '../constants/azure.constants';
import type { AzurePrice, AzureRegionPrices, AzureSku } from '../types/azure.types';
import { architectureOf, capability, diskTier, isOrderable, toRegionPrices } from '../utils/azure.utils';

import { AzureApiClient } from './azure-api.client';

/** What a subscription can order: regions, sizes with prices, and images. */
export class AzureCatalogClient {
  /** The price list is public, so no credentials are sent there. */
  private readonly prices = new CloudHttp({
    baseUrl: 'https://prices.azure.com',
    provider: 'Azure price list',
    secrets: [],
    readError: () => ({}),
  });

  constructor(private readonly api: AzureApiClient) {}

  async listLocations(): Promise<CloudLocation[]> {
    const { data } = await this.api.request<{
      value?: Array<{
        name: string;
        displayName: string;
        metadata?: { regionType?: string; physicalLocation?: string };
      }>;
    }>('GET', `${this.api.subscriptionPath}/locations`, API.resources);

    return (data.value ?? [])
      .filter((location) => location.metadata?.regionType === 'Physical' && REGION_ID.test(location.name))
      .map((location) => ({
        id: location.name,
        name: location.displayName,
        city: location.metadata?.physicalLocation || undefined,
      }));
  }

  async listServerTypes(query: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    const region = requirePattern(query.region ?? DEFAULT_REGION, REGION_ID, 'region');
    const diskSizeGb = normalizeDiskSizeGb(query.diskSizeGb);
    const [skus, prices] = await Promise.all([this.listSkus(region), this.regionPrices(region)]);
    const disk = prices.disks[diskTier(diskSizeGb)];
    const extrasPerMonth =
      disk === undefined || prices.address === null ? null : disk + prices.address * HOURS_PER_MONTH;

    return skus
      .filter((sku) => isOrderable(sku) && architectureOf(sku))
      .map((sku) => {
        const id = String(sku.name);
        const hourly = prices.sizes[id];
        // Without disk and address prices the total would be too low, so the size stays without a price.
        const monthly =
          hourly === undefined || extrasPerMonth === null ? undefined : hourly * HOURS_PER_MONTH + extrasPerMonth;

        return {
          id,
          name: id.replace(/^Standard_/, '').replace(/_/g, ' '),
          cores: Number(capability(sku, 'vCPUs') ?? 0),
          memory: Number(capability(sku, 'MemoryGB') ?? 0),
          disk: diskSizeGb,
          ...(monthly === undefined
            ? {}
            : { priceMonthly: roundPrice(monthly), priceHourly: roundPrice(monthly / HOURS_PER_MONTH, 6) }),
          currency: 'EUR',
          architecture: architectureOf(sku),
          description: id,
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    return IMAGES.map((image) => ({
      distribution: image.distribution,
      version: image.version,
      // The variant for the processor and generation is chosen when a server is created.
      ref: `${image.distribution}-${image.version}`,
      label: image.label,
      architectures: ['x86', 'arm'],
    }));
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    requirePattern(serverType, VM_SIZE, 'server type');

    const sku = (await this.listSkus(region)).find((entry) => entry.name === serverType);

    if (!sku) {
      return { isAvailable: false, reason: 'Server type not available in region' };
    }

    return isOrderable(sku)
      ? { isAvailable: true }
      : { isAvailable: false, reason: 'Server type not available for this subscription' };
  }

  async listSkus(region: string): Promise<AzureSku[]> {
    requirePattern(region, REGION_ID, 'region');

    const { data } = await this.api.request<{ value?: AzureSku[] }>(
      'GET',
      `${this.api.subscriptionPath}/providers/Microsoft.Compute/skus`,
      API.skus,
      undefined,
      { $filter: `location eq '${region}'` },
    );

    return (data.value ?? []).filter((sku) => sku.resourceType === 'virtualMachines' && sku.name);
  }

  /** Public list prices in EUR; no credentials involved. */
  private async regionPrices(region: string): Promise<AzureRegionPrices> {
    return await cachedPublicPrices(`azure:${region}`, async () => {
      const filter = (service: string, extra = ''): string =>
        `serviceName eq '${service}' and armRegionName eq '${region}' and priceType eq 'Consumption'${extra}`;
      const [machines, disks, addresses] = await Promise.all([
        this.retailPrices(filter('Virtual Machines')),
        this.retailPrices(filter('Storage', " and productName eq 'Standard SSD Managed Disks'")),
        this.retailPrices(filter('Virtual Network', " and productName eq 'IP Addresses'")),
      ]);

      return toRegionPrices(machines, disks, addresses);
    });
  }

  private async retailPrices(filter: string): Promise<AzurePrice[]> {
    const items: AzurePrice[] = [];
    const now = Date.now();

    for (let page = 0; page < MAX_PRICE_PAGES; page++) {
      const { data } = await this.prices.request<{ Items?: AzurePrice[]; NextPageLink?: string | null }>(
        'GET',
        '/api/retail/prices',
        { params: { currencyCode: 'EUR', $filter: filter, $skip: page * 1000 } },
      );

      items.push(...(data.Items ?? []));

      if (!data.NextPageLink) {
        break;
      }
    }

    // Announced prices are listed early; of the rest the newest wins.
    return items
      .filter((item) => (item.retailPrice ?? 0) > 0 && !item.tierMinimumUnits)
      .filter((item) => !(Date.parse(item.effectiveStartDate ?? '') > now))
      .sort((a, b) => (a.effectiveStartDate ?? '').localeCompare(b.effectiveStartDate ?? ''));
  }
}
