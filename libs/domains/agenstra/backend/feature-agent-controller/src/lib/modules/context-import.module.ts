import type { ExternalContextImportProvider } from '@forepath/agenstra/backend/util-contributor-host';
import {
  DynamicProviderLoaderService,
  registerDynamicProviders,
} from '@forepath/shared/backend/util-dynamic-provider-registry';
import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ContextImportController } from '../controllers/context-import.controller';
import { AtlassianSiteConnectionEntity } from '../entities/atlassian-site-connection.entity';
import { ExternalImportConfigEntity } from '../entities/external-import-config.entity';
import { ExternalImportSyncMarkerEntity } from '../entities/external-import-sync-marker.entity';
import { ExternalImportProviderFactory } from '../providers/external-import-provider.factory';
import { CONTEXT_IMPORT_PROVIDERS } from '../providers/external-import-provider.tokens';
import { AgenstraSearchModule } from '../search/agenstra-search.module';
import { AtlassianSiteConnectionService } from '../services/atlassian-site-connection.service';
import { ContextImportOrchestratorService } from '../services/context-import-orchestrator.service';
import { ExternalImportConfigService } from '../services/external-import-config.service';
import { ExternalImportSyncMarkerService } from '../services/external-import-sync-marker.service';

import { AgenstraNotificationsModule } from './agenstra-notifications.module';
import { ClientsModule } from './clients.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AtlassianSiteConnectionEntity,
      ExternalImportConfigEntity,
      ExternalImportSyncMarkerEntity,
    ]),
    forwardRef(() => ClientsModule),
    AgenstraSearchModule,
    AgenstraNotificationsModule,
  ],
  controllers: [ContextImportController],
  providers: [
    ExternalImportProviderFactory,
    ExternalImportSyncMarkerService,
    AtlassianSiteConnectionService,
    ExternalImportConfigService,
    ContextImportOrchestratorService,
    DynamicProviderLoaderService,
    {
      provide: CONTEXT_IMPORT_PROVIDERS,
      useFactory: async (factory: ExternalImportProviderFactory, dynamicLoader: DynamicProviderLoaderService) => {
        await registerDynamicProviders<ExternalContextImportProvider>({
          envKey: 'DYNAMIC_CONTEXT_IMPORT_PROVIDERS',
          criticality: 'optional',
          register: (provider) => factory.registerProvider(provider),
          dynamicLoader,
          loggerContext: 'ExternalImportProviderFactory',
        });

        return factory;
      },
      inject: [ExternalImportProviderFactory, DynamicProviderLoaderService],
    },
  ],
  exports: [
    AtlassianSiteConnectionService,
    ExternalImportSyncMarkerService,
    ContextImportOrchestratorService,
    ExternalImportConfigService,
  ],
})
export class ContextImportModule {}
