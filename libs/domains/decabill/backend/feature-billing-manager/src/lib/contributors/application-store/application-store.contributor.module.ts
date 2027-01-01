import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DnsZoneGrantEntity } from '../../dns/entities/dns-zone-grant.entity';
import { DnsZoneEntity } from '../../dns/entities/dns-zone.entity';
import { DnsZoneGrantsRepository } from '../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../dns/repositories/dns-zones.repository';
import { LeasedHostnameDnsService } from '../../dns/services/leased-hostname-dns.service';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { AddonEntity } from '../../entities/addon.entity';
import { BillingAuditLogEntity } from '../../entities/billing-audit-log.entity';
import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../../entities/customer-reference.entity';
import { ReservedHostnameEntity } from '../../entities/reserved-hostname.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { BillingAuditLogsRepository } from '../../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { ReservedHostnamesRepository } from '../../repositories/reserved-hostnames.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { HostnameReservationService } from '../../services/hostname-reservation.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { ContainerManagerContributorModule } from '../container-manager/container-manager.contributor.module';
import { ContainerManagerModuleApi } from '../container-manager/services/container-manager-module-api.service';
import { DnsManagerContributorModule } from '../dns-manager/dns-manager.contributor.module';
import { NetworkManagerContributorModule } from '../network-manager/network-manager.contributor.module';
import { registerHostPortClaims } from '../network-manager/utils/network-manager-port-claims.utils';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { APP_STORE_MODULE_KEY } from './constants/application-store.constants';
import { AdminApplicationStoreServiceController } from './controllers/admin-application-store-service.controller';
import { AdminApplicationStoreController } from './controllers/admin-application-store.controller';
import { ApplicationStoreServiceController } from './controllers/application-store-service.controller';
import { ApplicationStoreController } from './controllers/application-store.controller';
import { APP_STORE_ENTITIES } from './entities/application-store.entities';
import { AppStoreInstallationsRepository } from './repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from './repositories/app-store-operations.repository';
import { AppStoreRepositoriesRepository } from './repositories/app-store-repositories.repository';
import { AppStoreSwarmChangesRepository } from './repositories/app-store-swarm-changes.repository';
import { AppStoreTemplateVersionsRepository } from './repositories/app-store-template-versions.repository';
import { AppStoreWebCleanupsRepository } from './repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from './repositories/app-store-web-entries.repository';
import { AppStoreAccessService } from './services/app-store-access.service';
import { AppStoreCatalogService } from './services/app-store-catalog.service';
import { AppStoreEventsService } from './services/app-store-events.service';
import { AppStoreGitService } from './services/app-store-git.service';
import { AppStoreHostOptionsService } from './services/app-store-host-options.service';
import { AppStoreInstallationsService } from './services/app-store-installations.service';
import { AppStoreLifecycleService } from './services/app-store-lifecycle.service';
import { AppStoreModuleApi } from './services/app-store-module-api.service';
import { AppStoreOperationsService } from './services/app-store-operations.service';
import { AppStorePlannerService } from './services/app-store-planner.service';
import { AppStoreSwarmAccessService } from './services/app-store-swarm-access.service';
import { AppStoreSwarmInstallationsService } from './services/app-store-swarm-installations.service';
import { AppStoreSwarmOperationsService } from './services/app-store-swarm-operations.service';
import { AppStoreSyncService } from './services/app-store-sync.service';
import { AppStoreWebEntryService } from './services/app-store-web-entry.service';

export const APP_STORE_CONTRIBUTOR_KEY = APP_STORE_MODULE_KEY;

/**
 * Application Store add-on contributor: signed template repositories, the catalog, installations as Container
 * Manager compose projects or stacks owned by the store, and the add-on module. Builds on the Container Manager (required) and
 * uses the DNS Manager and Network Manager module APIs when they are active.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      SubscriptionAddonEntity,
      AddonEntity,
      BillingAuditLogEntity,
      DnsZoneEntity,
      DnsZoneGrantEntity,
      ReservedHostnameEntity,
      CustomerProfileEntity,
      CustomerReferenceEntity,
      UserEntity,
      ...APP_STORE_ENTITIES,
    ]),
    ContainerManagerContributorModule,
    DnsManagerContributorModule,
    NetworkManagerContributorModule,
  ],
  controllers: [
    ApplicationStoreController,
    ApplicationStoreServiceController,
    AdminApplicationStoreController,
    AdminApplicationStoreServiceController,
  ],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    DnsZonesRepository,
    DnsZoneGrantsRepository,
    ReservedHostnamesRepository,
    HostnameReservationService,
    LeasedHostnameDnsService,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    CustomerProfilesRepository,
    UsersRepository,
    BillingEmailPublisher,
    AppStoreRepositoriesRepository,
    AppStoreTemplateVersionsRepository,
    AppStoreInstallationsRepository,
    AppStoreOperationsRepository,
    AppStoreWebEntriesRepository,
    AppStoreWebCleanupsRepository,
    AppStoreSwarmChangesRepository,
    AppStoreAccessService,
    AppStoreGitService,
    AppStoreEventsService,
    AppStoreSyncService,
    AppStoreCatalogService,
    AppStoreHostOptionsService,
    AppStorePlannerService,
    AppStoreOperationsService,
    AppStoreInstallationsService,
    AppStoreSwarmAccessService,
    AppStoreWebEntryService,
    AppStoreSwarmOperationsService,
    AppStoreSwarmInstallationsService,
    AppStoreLifecycleService,
    AppStoreModuleApi,
  ],
  exports: [AppStoreInstallationsService, AppStoreModuleApi],
})
export class ApplicationStoreContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly lifecycle: AppStoreLifecycleService,
    private readonly sync: AppStoreSyncService,
    private readonly runner: AppStoreOperationsService,
    private readonly swarmRunner: AppStoreSwarmOperationsService,
    private readonly moduleApi: AppStoreModuleApi,
    private readonly containerManager: ContainerManagerModuleApi,
  ) {}

  onModuleInit(): void {
    registerHostPortClaims(APP_STORE_MODULE_KEY, async (itemId) => await this.moduleApi.portClaims(itemId));
    this.containerManager.registerOwnerLookup(
      APP_STORE_MODULE_KEY,
      async (itemId, project, refs) => await this.moduleApi.ownsProject(itemId, project, refs),
    );

    for (const module of createBuiltinAddonModules({
      lifecycle: this.lifecycle,
      sync: this.sync,
      runner: this.runner,
      swarmRunner: this.swarmRunner,
    })) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const APPLICATION_STORE_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: APP_STORE_CONTRIBUTOR_KEY,
  nestModule: ApplicationStoreContributorModule,
};
