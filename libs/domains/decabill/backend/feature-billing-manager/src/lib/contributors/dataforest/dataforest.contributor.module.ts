import { RedisCacheModule, RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { Module, type OnModuleInit } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createCloudProviderModule } from '../shared/cloud-provider.module-factory';

import {
  DATAFOREST_CATALOG_CURRENCY,
  DATAFOREST_PROVIDER_ID,
  DATAFOREST_PROVIDER_METADATA,
} from './dataforest-provider.constants';

export { DATAFOREST_PROVIDER_ID };

@Module({ imports: [RedisCacheModule] })
export class DataforestContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly redisCache: RedisCacheService,
  ) {}

  onModuleInit(): void {
    this.providerRegistry.register(DATAFOREST_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createCloudProviderModule({
        providerId: DATAFOREST_PROVIDER_ID,
        displayName: DATAFOREST_PROVIDER_METADATA.displayName,
        catalogCurrency: DATAFOREST_CATALOG_CURRENCY,
        assignsPublicIpLate: true,
        redisCache: this.redisCache,
      }),
    );
  }
}

export const DATAFOREST_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: DATAFOREST_PROVIDER_ID,
  nestModule: DataforestContributorModule,
};
