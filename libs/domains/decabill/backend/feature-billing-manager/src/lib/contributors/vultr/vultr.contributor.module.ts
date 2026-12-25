import { RedisCacheModule, RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { Module, type OnModuleInit } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createCloudProviderModule } from '../shared/cloud-provider.module-factory';

import { VULTR_CATALOG_CURRENCY, VULTR_PROVIDER_ID, VULTR_PROVIDER_METADATA } from './vultr-provider.constants';

export { VULTR_PROVIDER_ID };

@Module({ imports: [RedisCacheModule] })
export class VultrContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly redisCache: RedisCacheService,
  ) {}

  onModuleInit(): void {
    this.providerRegistry.register(VULTR_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createCloudProviderModule({
        providerId: VULTR_PROVIDER_ID,
        displayName: VULTR_PROVIDER_METADATA.displayName,
        catalogCurrency: VULTR_CATALOG_CURRENCY,
        assignsPublicIpLate: true,
        redisCache: this.redisCache,
      }),
    );
  }
}

export const VULTR_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: VULTR_PROVIDER_ID,
  nestModule: VultrContributorModule,
};
