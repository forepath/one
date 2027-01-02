import {
  type CloudArchitecture,
  type CloudAvailability,
  type CloudLocation,
  type CloudOsImage,
  CloudProviderError,
  type CloudServerType,
  type CloudServerTypeQuery,
} from '@forepath/shared/backend/util-cloud-providers';

import { HETZNER_DEFAULT_LOCATION } from '../constants/hetzner.constants';
import type { HetznerImage, HetznerLocation, HetznerServerType } from '../types/hetzner.types';
import { toOsImages, toPrice } from '../utils/hetzner.utils';

import type { HetznerApiClient } from './hetzner-api.client';

function isOfferedIn({ prices }: HetznerServerType, region: string): boolean {
  return prices.some(({ location }) => location === region);
}

/** What can be ordered at Hetzner, where and for how much. */
export class HetznerCatalogClient {
  constructor(private readonly api: HetznerApiClient) {}

  async listLocations(): Promise<CloudLocation[]> {
    const locations = await this.api.listAll<HetznerLocation>('/locations', 'locations');

    return locations.map(({ name, city, country, description }) => ({
      id: name,
      name: city?.trim() || description?.trim() || name,
      city: city?.trim() || undefined,
      country: country?.trim() || undefined,
    }));
  }

  /** Without a region all types, at the prices of Falkenstein. */
  async listServerTypes({ region }: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    return (await this.listTypes())
      .filter((type) => !type.deprecated && (!region || isOfferedIn(type, region)))
      .map(({ name, description, cores, memory, disk, architecture, prices }) => {
        const price = prices.find(({ location }) => location === (region ?? HETZNER_DEFAULT_LOCATION));

        return {
          id: name,
          name: description || name,
          cores,
          memory,
          disk,
          priceMonthly: toPrice(price?.price_monthly?.gross),
          priceHourly: toPrice(price?.price_hourly?.gross),
          currency: 'EUR',
          description,
          ...(architecture ? { architecture: architecture as CloudArchitecture } : {}),
        };
      });
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    return toOsImages(
      await this.api.listAll<HetznerImage>('/images', 'images', { type: 'system', status: 'available' }),
    );
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    const [types, isFull] = await Promise.all([this.listTypes(), this.isAccountFull()]);
    const type = types.find(({ name }) => name === serverType);
    const reason = !type
      ? 'Server type not found'
      : type.deprecated
        ? 'Server type deprecated'
        : !isOfferedIn(type, region)
          ? 'Server type not available in region'
          : isFull
            ? 'Provider account limit reached'
            : undefined;

    return reason
      ? {
          isAvailable: false,
          reason,
          availableTypes: types.filter((entry) => isOfferedIn(entry, region)).map(({ name }) => name),
        }
      : { isAvailable: true };
  }

  private async listTypes(): Promise<HetznerServerType[]> {
    return await this.api.listAll<HetznerServerType>('/server_types', 'server_types');
  }

  /** Accounts without this address have no known limit. */
  private async isAccountFull(): Promise<boolean> {
    try {
      const { limits } = await this.api.request<{
        limits?: { max_servers?: number | null; server_count?: number } | null;
      }>('GET', '/limits');

      return typeof limits?.max_servers === 'number' && (limits.server_count ?? 0) >= limits.max_servers;
    } catch (error) {
      if (error instanceof CloudProviderError && error.code === 'not_found') return false;

      throw error;
    }
  }
}
