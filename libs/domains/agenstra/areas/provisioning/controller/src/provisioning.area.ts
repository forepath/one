import { AGENSTRA_EVENTS, PROVIDER_NOTICES } from '@agenstra/notifications-api';
import { PROVISIONING } from '@agenstra/provisioning-api';
import {
  WORKSPACE_ACCESS,
  WORKSPACE_ADMINISTRATION,
  WORKSPACE_DETAILS,
  WORKSPACE_REMOVERS,
} from '@agenstra/workspaces-api';
import { defineAgenstraArea } from '@forepath/agenstra/backend/util-contributor-host';
import { provideApi } from '@forepath/shared/backend/util-contributors';
import {
  DynamicProviderLoaderService,
  registerDynamicProviders,
} from '@forepath/shared/backend/util-dynamic-provider-registry';
import { RedisCacheModule } from '@forepath/shared/backend/util-redis-cache';

import { INSTALLED_PROVIDERS } from './constants/installed-providers.tokens';
import { INSTALLED_PROVIDERS_VARIABLE, PROVISIONING_SETTINGS } from './constants/provisioning.settings';
import { ClientProvisioningController } from './controllers/client-provisioning.controller';
import { ProvisioningReferenceEntity } from './entities/provisioning-reference.entity';
import { ProvisioningReferencesRepository } from './repositories/provisioning-references.repository';
import { ProvisionedServersService } from './services/provisioned-servers.service';
import { ServerCatalogService } from './services/server-catalog.service';
import { ServerListenersService } from './services/server-listeners.service';
import { ServerProvidersService } from './services/server-providers.service';
import { ServerProvisioningService } from './services/server-provisioning.service';
import { ServersOfWorkspacesService } from './services/servers-of-workspaces.service';
import type { ProvisioningProvider } from './types/provisioning-provider.types';

export default defineAgenstraArea({
  key: 'provisioning',
  requires: [AGENSTRA_EVENTS, PROVIDER_NOTICES, WORKSPACE_ACCESS, WORKSPACE_ADMINISTRATION],
  provides: [provideApi(PROVISIONING, ServerProvidersService)],
  contributes: [WORKSPACE_DETAILS(ServersOfWorkspacesService), WORKSPACE_REMOVERS(ServersOfWorkspacesService)],
  settings: PROVISIONING_SETTINGS,
  entities: [ProvisioningReferenceEntity],
  imports: [RedisCacheModule],
  controllers: [ClientProvisioningController],
  providers: [
    ProvisioningReferencesRepository,
    ServerProvisioningService,
    ProvisionedServersService,
    ServerCatalogService,
    ServerListenersService,
    DynamicProviderLoaderService,
    // Before the clouds of contributors, which leave a provider of a package in place
    {
      provide: INSTALLED_PROVIDERS,
      inject: [ServerProvidersService, DynamicProviderLoaderService],
      useFactory: async (
        providers: ServerProvidersService,
        dynamicLoader: DynamicProviderLoaderService,
      ): Promise<ServerProvidersService> => {
        await registerDynamicProviders<ProvisioningProvider>({
          envKey: INSTALLED_PROVIDERS_VARIABLE,
          criticality: 'critical',
          register: (provider) => providers.add(provider),
          dynamicLoader,
          loggerContext: ServerProvidersService.name,
        });

        return providers;
      },
    },
  ],
});
