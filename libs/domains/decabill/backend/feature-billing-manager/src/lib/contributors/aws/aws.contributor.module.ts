import { RedisCacheModule, RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { Module, type OnModuleInit } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createCloudProviderModule } from '../shared/cloud-provider.module-factory';

import { AWS_CATALOG_CURRENCY, AWS_PROVIDER_ID, AWS_PROVIDER_METADATA } from './aws-provider.constants';

export { AWS_PROVIDER_ID };

@Module({ imports: [RedisCacheModule] })
export class AwsContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly redisCache: RedisCacheService,
  ) {}

  onModuleInit(): void {
    this.providerRegistry.register(AWS_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createCloudProviderModule({
        providerId: AWS_PROVIDER_ID,
        displayName: AWS_PROVIDER_METADATA.displayName,
        catalogCurrency: AWS_CATALOG_CURRENCY,
        redisCache: this.redisCache,
      }),
    );
  }
}

export const AWS_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: AWS_PROVIDER_ID,
  nestModule: AwsContributorModule,
};
