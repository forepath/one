import { RedisCacheModule, RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { Module, type OnModuleInit } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createCloudProviderModule } from '../shared/cloud-provider.module-factory';

import { AZURE_CATALOG_CURRENCY, AZURE_PROVIDER_ID, AZURE_PROVIDER_METADATA } from './azure-provider.constants';

export { AZURE_PROVIDER_ID };

@Module({ imports: [RedisCacheModule] })
export class AzureContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly redisCache: RedisCacheService,
  ) {}

  onModuleInit(): void {
    this.providerRegistry.register(AZURE_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createCloudProviderModule({
        providerId: AZURE_PROVIDER_ID,
        displayName: AZURE_PROVIDER_METADATA.displayName,
        catalogCurrency: AZURE_CATALOG_CURRENCY,
        redisCache: this.redisCache,
      }),
    );
  }
}

export const AZURE_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: AZURE_PROVIDER_ID,
  nestModule: AzureContributorModule,
};
