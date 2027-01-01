import { Module, type OnModuleInit } from '@nestjs/common';

import { DnsProviderFactory } from '../../dns/providers/dns-provider.factory';
import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createDomainRegistrarModule } from '../shared/domain-registrar.module-factory';

import { DynadotDnsProvider } from './dynadot-dns.provider';
import { DynadotClient } from './dynadot.client';
import { DYNADOT_PROVIDER_ID, DYNADOT_PROVIDER_METADATA } from './dynadot.constants';

/** Dynadot as registrar and as DNS provider. */
@Module({})
export class DynadotContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly dnsProviders: DnsProviderFactory,
  ) {}

  onModuleInit(): void {
    const api = new DynadotClient();

    this.providerRegistry.register(DYNADOT_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createDomainRegistrarModule({
        providerId: DYNADOT_PROVIDER_ID,
        catalogCurrency: 'USD',
        api,
      }),
    );
    this.dnsProviders.registerProvider(new DynadotDnsProvider(api));
  }
}

export const DYNADOT_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: DYNADOT_PROVIDER_ID,
  nestModule: DynadotContributorModule,
};
