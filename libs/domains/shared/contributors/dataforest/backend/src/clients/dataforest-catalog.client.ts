import {
  type CloudAvailability,
  type CloudLocation,
  type CloudOsImage,
  CloudProviderError,
  type CloudServerType,
  type CloudServerTypeQuery,
  requirePattern,
} from '@forepath/shared/backend/util-cloud-providers';

import { MAX_PAGES, MODEL_ID, REGION_ID } from '../constants/dataforest.constants';
import type { DataforestRegion } from '../types/dataforest.types';
import { imagesOf, modelsOf } from '../utils/dataforest-catalog.utils';
import { isAvailable, sumPrices } from '../utils/dataforest.utils';

import { DataforestApiClient } from './dataforest-api.client';

/** What a team can order: regions, server types with prices and stock, and images. */
export class DataforestCatalogClient {
  constructor(private readonly api: DataforestApiClient) {}

  async listLocations(): Promise<CloudLocation[]> {
    return (await this.listRegions()).map((region) => ({
      id: region.slug,
      name: region.name || region.slug,
      city: region.city,
      country: region.country_code,
    }));
  }

  /** Prices are net and contain the public IPv4 address every server gets. */
  async listServerTypes(query: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    const types = new Map<string, CloudServerType>();

    for (const region of await this.fetchRegions(query.region)) {
      for (const { model } of modelsOf(region)) {
        if (!types.has(model.slug)) {
          types.set(model.slug, {
            id: model.slug,
            name: model.name || model.slug,
            cores: model.cpu,
            memory: model.memory,
            disk: model.storage,
            priceMonthly: sumPrices(model.max_price_per_month, model.max_ipv4_price_per_month, 4),
            priceHourly: sumPrices(model.price_per_hour, model.ipv4_price_per_hour, 6),
            currency: 'EUR',
            architecture: 'x86',
            description: model.name || model.slug,
          });
        }
      }
    }

    return [...types.values()];
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    const images = new Map<string, CloudOsImage>();

    for (const region of await this.fetchRegions()) {
      for (const image of imagesOf(region)) {
        if (!images.has(image.ref)) {
          images.set(image.ref, image);
        }
      }
    }

    return [...images.values()];
  }

  async checkAvailability(regionId: string, serverType: string): Promise<CloudAvailability> {
    requirePattern(serverType, MODEL_ID, 'server type');

    const region = await this.fetchRegion(regionId, true);
    const models = modelsOf(region).map(({ model }) => model);
    const availableTypes = models.filter((model) => isAvailable(model.capacity)).map((model) => model.slug);
    const model = models.find(({ slug }) => slug === serverType);

    if (!model) {
      return { isAvailable: false, reason: 'Server type not found', availableTypes };
    }

    if (!isAvailable(region.ipv4)) {
      return { isAvailable: false, reason: 'No public IPv4 address available in region', availableTypes: [] };
    }

    if (isAvailable(model.capacity)) {
      return { isAvailable: true };
    }

    return {
      isAvailable: false,
      reason:
        model.capacity?.capacity_reason === 'ERR_QUOTA_EXCEEDED'
          ? 'The limit of the dataforest team is reached'
          : 'Server type not available in region',
      availableTypes,
    };
  }

  async fetchRegion(regionId: string, checkAvailability = false): Promise<DataforestRegion> {
    const { data } = await this.api.request<{ data?: DataforestRegion }>(
      'GET',
      `/regions/${requirePattern(regionId, REGION_ID, 'region')}`,
      { params: { locale: 'en', ...(checkAvailability ? { check_availability: 'true' } : {}) } },
    );

    if (!data.data) {
      throw new CloudProviderError('failed', 'dataforest returned no region');
    }

    return { ...data.data, slug: regionId };
  }

  private async listRegions(): Promise<DataforestRegion[]> {
    const regions: DataforestRegion[] = [];

    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data } = await this.api.request<{ data?: DataforestRegion[]; meta?: { total_pages?: number } }>(
        'GET',
        '/regions',
        { params: { page, limit: 50 } },
      );

      regions.push(...(data.data ?? []));

      if (page >= (data.meta?.total_pages ?? 1)) {
        break;
      }
    }

    return regions.filter((region) => region.is_active !== false);
  }

  /** Catalog of one region, or of every region. */
  private async fetchRegions(regionId?: string): Promise<DataforestRegion[]> {
    if (regionId) {
      return [await this.fetchRegion(regionId)];
    }

    const regions: DataforestRegion[] = [];

    for (const { slug } of await this.listRegions()) {
      regions.push(await this.fetchRegion(slug));
    }

    return regions;
  }
}
