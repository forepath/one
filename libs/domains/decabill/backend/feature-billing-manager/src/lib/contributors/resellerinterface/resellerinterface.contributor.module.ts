import { Module, type OnModuleInit } from '@nestjs/common';

import { DnsProviderFactory } from '../../dns/providers/dns-provider.factory';
import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { createDomainRegistrarModule } from '../shared/domain-registrar.module-factory';

import { ResellerInterfaceDnsProvider } from './resellerinterface-dns.provider';
import { ResellerInterfaceClient } from './resellerinterface.client';
import { RESELLERINTERFACE_PROVIDER_ID, RESELLERINTERFACE_PROVIDER_METADATA } from './resellerinterface.constants';

/** ResellerInterface as registrar and as DNS provider. */
@Module({})
export class ResellerInterfaceContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly dnsProviders: DnsProviderFactory,
  ) {}

  onModuleInit(): void {
    const api = new ResellerInterfaceClient();

    this.providerRegistry.register(RESELLERINTERFACE_PROVIDER_METADATA);
    this.providerModuleRegistry.register(
      createDomainRegistrarModule({
        providerId: RESELLERINTERFACE_PROVIDER_ID,
        catalogCurrency: 'EUR',
        api,
      }),
    );
    this.dnsProviders.registerProvider(new ResellerInterfaceDnsProvider(api));
  }
}

export const RESELLERINTERFACE_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: RESELLERINTERFACE_PROVIDER_ID,
  nestModule: ResellerInterfaceContributorModule,
};
