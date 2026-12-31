import { Module, type OnModuleInit } from '@nestjs/common';

import { DnsProviderFactory } from '../../dns/providers/dns-provider.factory';
import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createDomainRegistrarModule } from '../shared/domain-registrar.module-factory';

import { OpenSrsDnsProvider } from './opensrs-dns.provider';
import { OpenSrsClient } from './opensrs.client';
import { OPENSRS_PROVIDER_ID, OPENSRS_PROVIDER_METADATA } from './opensrs.constants';

/** OpenSRS as registrar and as DNS provider. */
@Module({})
export class OpenSrsContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly dnsProviders: DnsProviderFactory,
  ) {}

  onModuleInit(): void {
    const api = new OpenSrsClient();

    this.providerRegistry.register(OPENSRS_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createDomainRegistrarModule({
        providerId: OPENSRS_PROVIDER_ID,
        catalogCurrency: 'USD',
        api,
      }),
    );
    this.dnsProviders.registerProvider(new OpenSrsDnsProvider(api));
  }
}

export const OPENSRS_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: OPENSRS_PROVIDER_ID,
  nestModule: OpenSrsContributorModule,
};
