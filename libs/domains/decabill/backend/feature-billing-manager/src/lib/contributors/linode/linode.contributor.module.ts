import { RedisCacheModule, RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { Module, type OnModuleInit } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createCloudProviderModule } from '../shared/cloud-provider.module-factory';

import { LINODE_CATALOG_CURRENCY, LINODE_PROVIDER_ID, LINODE_PROVIDER_METADATA } from './linode-provider.constants';

export { LINODE_PROVIDER_ID };

@Module({ imports: [RedisCacheModule] })
export class LinodeContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly redisCache: RedisCacheService,
  ) {}

  onModuleInit(): void {
    this.providerRegistry.register(LINODE_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createCloudProviderModule({
        providerId: LINODE_PROVIDER_ID,
        displayName: LINODE_PROVIDER_METADATA.displayName,
        catalogCurrency: LINODE_CATALOG_CURRENCY,
        redisCache: this.redisCache,
      }),
    );
  }
}

export const LINODE_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: LINODE_PROVIDER_ID,
  nestModule: LinodeContributorModule,
};
