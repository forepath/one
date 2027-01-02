import type {
  CloudAvailability,
  CloudLocation,
  CloudOsImage,
  CloudServerType,
  CloudServerTypeQuery,
} from '@forepath/shared/backend/util-cloud-providers';

import type { DigitalOceanImage, DigitalOceanRegion, DigitalOceanSize } from '../types/digital-ocean.types';
import { toOsImages } from '../utils/digital-ocean-images.utils';

import type { DigitalOceanApiClient } from './digital-ocean-api.client';

function isOrderable({ available, deprecated }: DigitalOceanSize): boolean {
  return available && !deprecated;
}

function isOfferedIn({ regions }: DigitalOceanSize, region: string): boolean {
  return regions?.includes(region) !== false;
}

/** What can be ordered at DigitalOcean. Prices are the same in every region. */
export class DigitalOceanCatalogClient {
  constructor(private readonly api: DigitalOceanApiClient) {}

  async listLocations(): Promise<CloudLocation[]> {
    const regions = await this.api.listAll<DigitalOceanRegion>('/regions', 'regions');

    return regions
      .filter(({ available }) => available)
      .map(({ slug, name }) => ({ id: slug, name: name?.trim() || slug }));
  }

  async listServerTypes({ region }: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    return (await this.listSizes())
      .filter((size) => isOrderable(size) && (!region || isOfferedIn(size, region)))
      .map(({ slug, vcpus, memory, disk, price_monthly, price_hourly, description }) => ({
        id: slug,
        name: slug.toUpperCase(),
        cores: vcpus,
        memory: memory / 1024,
        disk,
        priceMonthly: price_monthly,
        priceHourly: price_hourly,
        currency: 'USD',
        description: description || slug,
        architecture: 'x86',
      }));
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    return toOsImages(await this.api.listAll<DigitalOceanImage>('/images', 'images', { type: 'distribution' }));
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    const sizes = await this.listSizes();
    const size = sizes.find(({ slug }) => slug === serverType);

    if (size && isOrderable(size) && isOfferedIn(size, region)) return { isAvailable: true };

    return {
      isAvailable: false,
      reason: size ? 'Server type not available in region' : 'Server type not found',
      availableTypes: sizes.filter((entry) => isOrderable(entry) && isOfferedIn(entry, region)).map(({ slug }) => slug),
    };
  }

  private async listSizes(): Promise<DigitalOceanSize[]> {
    return await this.api.listAll<DigitalOceanSize>('/sizes', 'sizes');
  }
}
