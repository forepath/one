import { RedisCacheModule } from '@forepath/shared/backend/util-redis-cache';
import { Module, type OnModuleInit } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { requireProviderApiToken } from '../../utils/provider-env-defaults.utils';
import { createPowerStateSuspensionHooks } from '../../utils/server-suspension.utils';

import { DigitalOceanCatalogService } from './digital-ocean-catalog.service';
import {
  DIGITAL_OCEAN_CATALOG_CURRENCY,
  DIGITAL_OCEAN_PROVIDER_ID,
  DIGITAL_OCEAN_PROVIDER_METADATA,
} from './digital-ocean-provider.constants';
import { DigitaloceanProvisioningService } from './digitalocean-provisioning.service';

export { DIGITAL_OCEAN_PROVIDER_ID };

@Module({
  imports: [RedisCacheModule],
  providers: [DigitaloceanProvisioningService, DigitalOceanCatalogService],
})
export class DigitalOceanContributorModule implements OnModuleInit {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly provisioningService: DigitaloceanProvisioningService,
    private readonly catalogService: DigitalOceanCatalogService,
  ) {}

  onModuleInit(): void {
    this.providerRegistry.register(DIGITAL_OCEAN_PROVIDER_METADATA);

    this.providerModuleRegistry.register({
      id: DIGITAL_OCEAN_PROVIDER_ID,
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
          resizeDisk: false,
          apiToken: requireProviderApiToken(options?.credentials),
          sshPrivateKey: options?.sshPrivateKey,
        }),
      getLocations: (providerDefaults) => this.catalogService.getLocations(providerDefaults),
      getServerTypes: (providerDefaults, options) => this.catalogService.getServerTypes(providerDefaults, options),
      getOsImages: (providerDefaults) => this.catalogService.getOsImages(providerDefaults),
      verifyCredentials: (credentials) => this.catalogService.verifyCredentials(credentials),
      catalogCurrency: DIGITAL_OCEAN_CATALOG_CURRENCY,
      assignsPublicIpLate: true,
    });
  }
}

export const DIGITAL_OCEAN_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'provider',
  sourceKey: DIGITAL_OCEAN_PROVIDER_ID,
  nestModule: DigitalOceanContributorModule,
};
