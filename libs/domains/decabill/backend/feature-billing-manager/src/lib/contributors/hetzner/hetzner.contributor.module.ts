import { RedisCacheModule } from '@forepath/shared/backend/util-redis-cache';
import { Module, type OnModuleInit } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { requireProviderApiToken } from '../../utils/provider-env-defaults.utils';
import { createPowerStateSuspensionHooks } from '../../utils/server-suspension.utils';

import { HetznerAvailabilityService } from './hetzner-availability.service';
import { HetznerCatalogService } from './hetzner-catalog.service';
import { HETZNER_CATALOG_CURRENCY, HETZNER_PROVIDER_ID, HETZNER_PROVIDER_METADATA } from './hetzner-provider.constants';
import { HetznerProvisioningService } from './hetzner-provisioning.service';

export { HETZNER_PROVIDER_ID };

@Module({
  imports: [RedisCacheModule],
  providers: [HetznerProvisioningService, HetznerCatalogService, HetznerAvailabilityService],
})
export class HetznerContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly provisioningService: HetznerProvisioningService,
    private readonly catalogService: HetznerCatalogService,
    private readonly availabilityService: HetznerAvailabilityService,
  ) {}

  onModuleInit(): void {
    this.providerRegistry.register(HETZNER_PROVIDER_METADATA);

    this.providerModuleRegistry.register({
      id: HETZNER_PROVIDER_ID,
      collectMeters: async () => [],
      provision: (config, credentials) =>
        this.provisioningService.provisionServer(config as never, requireProviderApiToken(credentials)),
      deprovision: (serverId, credentials) =>
        this.provisioningService.deprovisionServer(serverId, requireProviderApiToken(credentials)),
      getServerInfo: (serverId, credentials) =>
        this.provisioningService.getServerInfo(serverId, requireProviderApiToken(credentials)),
      getServerMetrics: (serverId, query, credentials) =>
        this.provisioningService.getServerMetrics(serverId, query, requireProviderApiToken(credentials)),
      startServer: (serverId, credentials) =>
        this.provisioningService.startServer(serverId, requireProviderApiToken(credentials)),
      stopServer: (serverId, credentials) =>
        this.provisioningService.stopServer(serverId, requireProviderApiToken(credentials)),
      restartServer: (serverId, credentials) =>
        this.provisioningService.restartServer(serverId, requireProviderApiToken(credentials)),
      ...createPowerStateSuspensionHooks({
        getServerInfo: (serverId, credentials) =>
          this.provisioningService.getServerInfo(serverId, requireProviderApiToken(credentials)),
        stopServer: (serverId, credentials) =>
          this.provisioningService.stopServer(serverId, requireProviderApiToken(credentials)),
        startServer: (serverId, credentials) =>
          this.provisioningService.startServer(serverId, requireProviderApiToken(credentials)),
      }),
      changeServerType: (serverId, serverType, options) =>
        this.provisioningService.changeServerType(serverId, serverType, {
          upgradeDisk: false,
          apiToken: requireProviderApiToken(options?.credentials),
        }),
      getLocations: (providerDefaults) => this.catalogService.getLocations(providerDefaults),
      getServerTypes: (providerDefaults, options) => this.catalogService.getServerTypes(providerDefaults, options),
      getOsImages: (providerDefaults) => this.catalogService.getOsImages(providerDefaults),
      verifyCredentials: (credentials) => this.catalogService.verifyCredentials(credentials),
      catalogCurrency: HETZNER_CATALOG_CURRENCY,
      checkAvailability: (params) => this.availabilityService.checkAvailability(params),
    });
  }
}

export const HETZNER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: HETZNER_PROVIDER_ID,
  nestModule: HetznerContributorModule,
};
