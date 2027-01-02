import {
  type CloudAvailability,
  type CloudLocation,
  type CloudOsImage,
  type CloudServerType,
  type CloudServerTypeQuery,
  requirePattern,
} from '@forepath/shared/backend/util-cloud-providers';

import { EXCLUDED_CLASSES, REGION_ID, TYPE_ID } from '../constants/linode.constants';
import type { LinodeImage, LinodeType } from '../types/linode.types';
import { toOsImage } from '../utils/linode.utils';

import { LinodeApiClient } from './linode-api.client';

/** What an account can order: regions, server types with prices, and images. */
export class LinodeCatalogClient {
  constructor(private readonly api: LinodeApiClient) {}

  async listLocations(): Promise<CloudLocation[]> {
    const regions = await this.api.listAll<{
      id: string;
      label: string;
      country: string;
      status?: string;
      site_type?: string;
      capabilities?: string[];
    }>('/regions');

    // User data needs the metadata service; distributed sites offer other types and images.
    return regions
      .filter((region) => region.status !== 'outage' && region.site_type !== 'distributed')
      .filter((region) => region.capabilities?.includes('Linodes') && region.capabilities.includes('Metadata'))
      .map((region) => ({
        id: region.id,
        name: region.label,
        city: region.label.split(',')[0]?.trim(),
        country: region.country?.toUpperCase(),
      }));
  }

  async listServerTypes(query: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    const { region } = query;
    const types = await this.listTypes();
    const unavailable = region ? await this.unavailableTypes(region) : new Set<string>();

    return types
      .filter((type) => !unavailable.has(type.id))
      .map((type) => {
        const price = type.region_prices?.find((entry) => entry.id === region) ?? type.price;

        return {
          id: type.id,
          name: type.label,
          cores: type.vcpus,
          memory: type.memory / 1024,
          disk: Math.round(type.disk / 1024),
          priceMonthly: price.monthly ?? undefined,
          priceHourly: price.hourly ?? undefined,
          currency: 'USD',
          architecture: 'x86' as const,
          description: type.label,
        };
      });
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    return (await this.api.listAll<LinodeImage>('/images'))
      .map(toOsImage)
      .filter((image): image is CloudOsImage => image !== null);
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    requirePattern(serverType, TYPE_ID, 'server type');

    const types = await this.listTypes();
    const unavailable = await this.unavailableTypes(region);
    const availableTypes = types.filter((type) => !unavailable.has(type.id)).map((type) => type.id);

    if (!types.some((type) => type.id === serverType)) {
      return { isAvailable: false, reason: 'Server type not found', availableTypes };
    }

    return unavailable.has(serverType)
      ? { isAvailable: false, reason: 'Server type not available in region', availableTypes }
      : { isAvailable: true };
  }

  async listTypes(): Promise<LinodeType[]> {
    return (await this.api.listAll<LinodeType>('/linode/types')).filter((type) => !EXCLUDED_CLASSES.has(type.class));
  }

  private async unavailableTypes(region: string): Promise<Set<string>> {
    requirePattern(region, REGION_ID, 'region');

    // The regional endpoint lists the types with limited availability; types it does not name are offered.
    const { data } = await this.api.request<Array<{ plan: string; available: boolean }>>(
      'GET',
      `/regions/${region}/availability`,
    );

    return new Set((Array.isArray(data) ? data : []).filter((entry) => !entry.available).map((entry) => entry.plan));
  }
}
