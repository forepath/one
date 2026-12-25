import {
  buildProviderLocationCatalog,
  fetchDigitalOceanRegions,
  getOrSetProviderLocationsCatalog,
} from '@forepath/shared/backend/util-provisioning-geography';
import { readRedisConnectionConfig } from '@forepath/shared/backend/util-queue';
import { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';

import { CustomerCloudVerificationError } from '../../cloud-accounts/constants/customer-cloud.constants';
import type { OsImageDto } from '../../dto/os-image.dto';
import { ProviderLocationDto } from '../../dto/provider-location.dto';
import { ServerTypeDto } from '../../dto/server-type.dto';
import type {
  ProviderCredentialsVerification,
  ServerTypeCatalogOptions,
} from '../../services/provider-module-registry.service';
import { type ProvisioningCredentials, resolveProviderApiToken } from '../../utils/provider-env-defaults.utils';
import { getOrSetProviderOsImagesCatalog } from '../../utils/provider-os-images-cache.utils';

import {
  buildDigitalOceanFallbackOsImages,
  mapDigitalOceanOsImages,
  type DigitalOceanApiImage,
} from './digital-ocean-os-images.utils';
import { DIGITAL_OCEAN_CATALOG_CURRENCY, DIGITAL_OCEAN_PROVIDER_ID } from './digital-ocean-provider.constants';

const DIGITALOCEAN_API_BASE = 'https://api.digitalocean.com/v2';

function parseProviderPrice(value: number | string | null | undefined): number | undefined {
  if (value == null) {
    return undefined;
  }

  const parsed = typeof value === 'number' ? value : Number(value);

  return Number.isFinite(parsed) ? parsed : undefined;
}

interface DigitalOceanSize {
  slug: string;
  memory: number;
  vcpus: number;
  disk: number;
  price_monthly: number;
  price_hourly: number;
  available: boolean;
  description?: string;
  deprecated?: boolean;
  regions?: string[];
}

function verificationErrorOf(error: AxiosError): CustomerCloudVerificationError {
  const status = error.response?.status;

  return status === 401 || status === 403
    ? CustomerCloudVerificationError.REJECTED
    : CustomerCloudVerificationError.UNREACHABLE;
}

@Injectable()
export class DigitalOceanCatalogService {
  private readonly logger = new Logger(DigitalOceanCatalogService.name);

  constructor(private readonly redisCache: RedisCacheService) {}

  /**
   * Customer cloud account credentials: the token must be accepted and allowed to create resources. The write check
   * posts an empty SSH key (rejected as invalid input by write tokens, forbidden for read-only tokens); nothing is
   * created.
   */
  async verifyCredentials(credentials: ProvisioningCredentials): Promise<ProviderCredentialsVerification> {
    const token = credentials.apiToken?.trim();

    if (!token) {
      return { valid: false, error: CustomerCloudVerificationError.MISSING };
    }

    const headers = { Authorization: `Bearer ${token}` };

    try {
      await axios.get(`${DIGITALOCEAN_API_BASE}/account`, { headers, timeout: 15_000 });
    } catch (error) {
      return { valid: false, error: verificationErrorOf(error as AxiosError) };
    }

    try {
      await axios.post(`${DIGITALOCEAN_API_BASE}/account/keys`, {}, { headers, timeout: 15_000 });
    } catch (error) {
      const status = (error as AxiosError).response?.status;

      if (status === 422 || status === 400) {
        return { valid: true };
      }

      if (status === 403) {
        return { valid: false, error: CustomerCloudVerificationError.READ_ONLY };
      }

      return { valid: false, error: verificationErrorOf(error as AxiosError) };
    }

    // An empty key was accepted (never expected): treat as valid write access.
    return { valid: true };
  }

  async getLocations(providerDefaults?: Record<string, string>): Promise<ProviderLocationDto[]> {
    const apiToken = resolveProviderApiToken(DIGITAL_OCEAN_PROVIDER_ID, providerDefaults);

    if (!apiToken) {
      throw new BadRequestException('DIGITALOCEAN_API_TOKEN environment variable is not set');
    }

    const keyPrefix = readRedisConnectionConfig().keyPrefix;

    return getOrSetProviderLocationsCatalog(
      this.redisCache,
      { keyPrefix, providerId: DIGITAL_OCEAN_PROVIDER_ID, apiToken },
      async () => {
        try {
          const apiLocations = await fetchDigitalOceanRegions(apiToken);

          return buildProviderLocationCatalog(DIGITAL_OCEAN_PROVIDER_ID, apiLocations);
        } catch (error) {
          const axiosError = error as AxiosError;

          this.logger.warn(
            `Failed to fetch DigitalOcean regions from API, using static fallback catalog: ${axiosError.message}`,
          );

          return buildProviderLocationCatalog(DIGITAL_OCEAN_PROVIDER_ID, null);
        }
      },
    );
  }

  async getServerTypes(
    providerDefaults?: Record<string, string>,
    options?: ServerTypeCatalogOptions,
  ): Promise<ServerTypeDto[]> {
    const apiToken = resolveProviderApiToken(DIGITAL_OCEAN_PROVIDER_ID, providerDefaults);

    if (!apiToken) {
      throw new BadRequestException('DIGITALOCEAN_API_TOKEN environment variable is not set');
    }

    try {
      const response = await axios.get<{ sizes: DigitalOceanSize[] }>(`${DIGITALOCEAN_API_BASE}/sizes?per_page=200`, {
        headers: { Authorization: `Bearer ${apiToken}` },
      });
      const sizes = response.data.sizes ?? [];

      return (
        sizes
          .filter((size) => size.available && !size.deprecated)
          // Prices are the same in every region; only the offer differs.
          .filter((size) => !options?.region || size.regions?.includes(options.region) !== false)
          .map((size) => ({
            id: size.slug,
            name: size.slug.toUpperCase(),
            cores: size.vcpus,
            memory: size.memory / 1024,
            disk: size.disk,
            priceMonthly: parseProviderPrice(size.price_monthly),
            priceHourly: parseProviderPrice(size.price_hourly),
            currency: DIGITAL_OCEAN_CATALOG_CURRENCY,
            description: size.description || size.slug,
            // DigitalOcean droplets are x86 only.
            architecture: 'x86',
          }))
      );
    } catch (error) {
      const axiosError = error as AxiosError;

      throw new BadRequestException(`Failed to fetch server types: ${axiosError.message}`);
    }
  }

  /** Distribution images (canonical ids), cached in Valkey; static Ubuntu fallback when the API fails. */
  async getOsImages(providerDefaults?: Record<string, string>): Promise<OsImageDto[]> {
    const apiToken = resolveProviderApiToken(DIGITAL_OCEAN_PROVIDER_ID, providerDefaults);

    if (!apiToken) {
      throw new BadRequestException('DIGITALOCEAN_API_TOKEN environment variable is not set');
    }

    return getOrSetProviderOsImagesCatalog(
      this.redisCache,
      { keyPrefix: readRedisConnectionConfig().keyPrefix, providerId: DIGITAL_OCEAN_PROVIDER_ID },
      async () => {
        try {
          const response = await axios.get<{ images?: DigitalOceanApiImage[] }>(`${DIGITALOCEAN_API_BASE}/images`, {
            headers: { Authorization: `Bearer ${apiToken}` },
            params: { type: 'distribution', per_page: 200 },
          });
          const mapped = mapDigitalOceanOsImages(response.data.images ?? []);

          return mapped.length > 0
            ? { images: mapped, isFallback: false }
            : { images: buildDigitalOceanFallbackOsImages(), isFallback: true };
        } catch (error) {
          this.logger.warn(
            `Failed to fetch DigitalOcean images from API, using static fallback catalog: ${(error as AxiosError).message}`,
          );

          // Rejected credentials concern this service type only: never share that fallback provider-wide.
          const status = (error as AxiosError).response?.status;

          return {
            images: buildDigitalOceanFallbackOsImages(),
            isFallback: true,
            cacheable: status !== 401 && status !== 403,
          };
        }
      },
    );
  }
}
