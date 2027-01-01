import { Module, type OnModuleInit } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createDomainRegistrarModule } from '../shared/domain-registrar.module-factory';

import { CloudflareRegistrarClient } from './cloudflare-registrar.client';
import {
  CLOUDFLARE_REGISTRAR_PROVIDER_ID,
  CLOUDFLARE_REGISTRAR_PROVIDER_METADATA,
} from './cloudflare-registrar.constants';

/** CloudflareRegistrar as registrar. */
@Module({})
export class CloudflareRegistrarContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
  ) {}

  onModuleInit(): void {
    const api = new CloudflareRegistrarClient();

    this.providerRegistry.register(CLOUDFLARE_REGISTRAR_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createDomainRegistrarModule({
        providerId: CLOUDFLARE_REGISTRAR_PROVIDER_ID,
        catalogCurrency: 'USD',
        api,
      }),
    );
  }
}

export const CLOUDFLARE_REGISTRAR_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: CLOUDFLARE_REGISTRAR_PROVIDER_ID,
  nestModule: CloudflareRegistrarContributorModule,
};
