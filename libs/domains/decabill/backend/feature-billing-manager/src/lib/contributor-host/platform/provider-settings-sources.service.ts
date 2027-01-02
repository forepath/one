import { POSTAL_PROVIDERS, type PostalProvidersApi } from '@decabill/output-api';
import { PROVIDER_SETTINGS, type ProviderSettingsApi, type ProviderSettingsSource } from '@decabill/platform-api';
import type { PostalProvider } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';

import { BILLING_SETTINGS } from '../../constants/billing-settings.catalog';
import { DnsProviderFactory } from '../../dns/providers/dns-provider.factory';
import { CollectionProviderFactory } from '../../dunning/collection-providers/collection-provider.factory';
import { PaymentProcessorFactory } from '../../payment-processors/payment-processor.factory';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';

/**
 * Collects the settings that providers and add-ons declare, when all of them are loaded. Each kind of provider goes
 * with its area: dns, servers, payments, output, dunning and catalog.
 */
@Injectable()
export class ProviderSettingsSourcesService implements OnApplicationBootstrap {
  constructor(
    @Inject(PROVIDER_SETTINGS) private readonly providerSettings: ProviderSettingsApi,
    private readonly dnsProviders: DnsProviderFactory,
    private readonly paymentProcessors: PaymentProcessorFactory,
    @Inject(POSTAL_PROVIDERS) private readonly postalProviders: PostalProvidersApi<PostalProvider>,
    private readonly collectionProviders: CollectionProviderFactory,
    private readonly providerModules: ProviderModuleRegistryService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly addonModules: AddonModuleRegistryService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.providerSettings.register(
      this.listSources(),
      BILLING_SETTINGS.map(({ key }) => key),
    );
  }

  listSources(): ProviderSettingsSource[] {
    const sources: ProviderSettingsSource[] = [];

    for (const provider of this.dnsProviders.list()) {
      sources.push({ kind: 'dns', group: provider.getDisplayName(), settings: provider.settings });
    }

    for (const type of this.paymentProcessors.getRegisteredTypes()) {
      const processor = this.paymentProcessors.getProcessor(type);

      sources.push({ kind: 'payment', group: processor.getDisplayName(), settings: processor.settings });
    }

    for (const provider of this.postalProviders.list()) {
      sources.push({ kind: 'postal', group: provider.getDisplayName(), settings: provider.settings });
    }

    for (const type of this.collectionProviders.getRegisteredTypes()) {
      const provider = this.collectionProviders.findProvider(type);

      if (provider) {
        sources.push({ kind: 'collection', group: provider.getDisplayName(), settings: provider.settings });
      }
    }

    for (const module of this.providerModules.list()) {
      sources.push({
        kind: 'provisioning',
        group: this.providerRegistry.getProvider(module.id)?.displayName ?? module.id,
        settings: module.settings,
      });
    }

    for (const module of this.addonModules.list()) {
      sources.push({ kind: 'addon', group: module.displayName, moduleKey: module.key, settings: module.settings });
    }

    return sources;
  }
}
