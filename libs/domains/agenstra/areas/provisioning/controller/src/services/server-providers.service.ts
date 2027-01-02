import type { ProvisioningApi } from '@agenstra/provisioning-api';
import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { registerProviderLocationLabels } from '@forepath/shared/backend/util-provisioning-geography';
import { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { CloudServerProvider } from '../contributions/cloud-server.provider';
import type { ProvisioningProvider } from '../types/provisioning-provider.types';

/** Everything that can order servers: the clouds of contributors and providers of installed packages. */
@Injectable()
export class ServerProvidersService implements ProvisioningApi<CloudProvider> {
  private readonly logger = new Logger(ServerProvidersService.name);
  private readonly providers = new Map<string, ProvisioningProvider>();

  constructor(private readonly cache: RedisCacheService) {}

  addCloud(key: string, displayName: string, provider: CloudProvider): void {
    registerProviderLocationLabels(key, provider.locations);

    // A package from DYNAMIC_PROVISIONING_PROVIDERS may replace a built-in cloud
    if (!this.providers.has(key)) this.add(new CloudServerProvider({ key, displayName, provider }, this.cache));
  }

  add(provider: ProvisioningProvider): void {
    const type = provider.getType();

    if (this.providers.has(type)) {
      this.logger.warn(`Provider with type '${type}' is already registered. Overwriting existing provider.`);
    }

    this.providers.set(type, provider);
    this.logger.log(`Registered provisioning provider: ${type}`);
  }

  /** Also without credentials: servers that exist stay manageable once the credentials are back. */
  findByType(type: string): ProvisioningProvider | null {
    return this.providers.get(type) ?? null;
  }

  /** Those with complete credentials, which can order new servers. */
  listOffered(): ProvisioningProvider[] {
    return [...this.providers.values()].filter((provider) => provider.isConfigured?.() !== false);
  }

  /** Throws `BadRequestException` when no new servers can be ordered there. */
  getOffered(type: string): ProvisioningProvider {
    const offered = this.listOffered();
    const provider = offered.find((entry) => entry.getType() === type);

    if (!provider) {
      throw new BadRequestException(
        `Provider type '${type}' is not available. Available types: ${offered.map((entry) => entry.getType()).join(', ')}`,
      );
    }

    return provider;
  }
}
