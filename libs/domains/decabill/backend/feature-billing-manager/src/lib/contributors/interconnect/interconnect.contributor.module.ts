import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { AddonEntity } from '../../entities/addon.entity';
import { BillingAuditLogEntity } from '../../entities/billing-audit-log.entity';
import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../../entities/customer-reference.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { AddonMetricSampleEntity } from '../../metrics/addon-metric-sample.entity';
import { AddonMetricSamplesRepository } from '../../metrics/addon-metric-samples.repository';
import { AddonsRepository } from '../../repositories/addons.repository';
import { BillingAuditLogsRepository } from '../../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { NetworkManagerContributorModule } from '../network-manager/network-manager.contributor.module';
import { registerNetworkInterfaceOwner } from '../network-manager/utils/network-manager-interface-owners.utils';
import { registerHostPortClaims } from '../network-manager/utils/network-manager-port-claims.utils';
import { registerHostTunnels } from '../network-manager/utils/network-manager-tunnels.utils';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import {
  INTERCONNECT_DISPLAY_NAME,
  INTERCONNECT_INTERFACE_PREFIX,
  INTERCONNECT_MODULE_KEY,
} from './constants/interconnect.constants';
import { AdminInterconnectServiceController } from './controllers/admin-interconnect-service.controller';
import { AdminInterconnectController } from './controllers/admin-interconnect.controller';
import { InterconnectServiceController } from './controllers/interconnect-service.controller';
import { InterconnectController } from './controllers/interconnect.controller';
import { INTERCONNECT_ENTITIES } from './entities/interconnect.entities';
import { INTERCONNECT_REPOSITORIES } from './repositories/interconnect.repositories';
import { InterconnectAccessService } from './services/interconnect-access.service';
import { InterconnectAuditService } from './services/interconnect-audit.service';
import { InterconnectCollectService } from './services/interconnect-collect.service';
import { InterconnectEventsService } from './services/interconnect-events.service';
import { InterconnectHostService } from './services/interconnect-host.service';
import { InterconnectLifecycleService } from './services/interconnect-lifecycle.service';
import { InterconnectModuleApi } from './services/interconnect-module-api.service';
import { InterconnectNetworksService } from './services/interconnect-networks.service';
import { InterconnectPeeringsService } from './services/interconnect-peerings.service';
import { InterconnectReconcilerService } from './services/interconnect-reconciler.service';
import { InterconnectServiceOverviewService } from './services/interconnect-service-overview.service';
import { InterconnectTopologyService } from './services/interconnect-topology.service';
import { InterconnectTransitSecretsService } from './services/interconnect-transit-secrets.service';

export const INTERCONNECT_CONTRIBUTOR_KEY = INTERCONNECT_MODULE_KEY;

/**
 * Interconnect add-on contributor: customer networks across servers (API, entities, reconcile and collect jobs, the
 * add-on module). Host changes go through the Network Manager pipeline ({@link NetworkManagerContributorModule}'s
 * module API); tooling, FRR and detection through the global NodeExecutionService. The peering emails use a local
 * BillingEmailPublisher (the email dispatcher is provided globally).
 */
@Module({
  imports: [
    NetworkManagerContributorModule,
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      SubscriptionAddonEntity,
      AddonEntity,
      BillingAuditLogEntity,
      AddonMetricSampleEntity,
      CustomerProfileEntity,
      CustomerReferenceEntity,
      UserEntity,
      ...INTERCONNECT_ENTITIES,
    ]),
  ],
  controllers: [
    InterconnectController,
    AdminInterconnectController,
    InterconnectServiceController,
    AdminInterconnectServiceController,
  ],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    AddonsRepository,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    AddonMetricSamplesRepository,
    CustomerProfilesRepository,
    UsersRepository,
    BillingEmailPublisher,
    ...INTERCONNECT_REPOSITORIES,
    InterconnectTransitSecretsService,
    InterconnectEventsService,
    InterconnectAuditService,
    InterconnectAccessService,
    InterconnectHostService,
    InterconnectTopologyService,
    InterconnectReconcilerService,
    InterconnectNetworksService,
    InterconnectPeeringsService,
    InterconnectCollectService,
    InterconnectServiceOverviewService,
    InterconnectLifecycleService,
    InterconnectModuleApi,
  ],
  exports: [InterconnectModuleApi, InterconnectNetworksService, InterconnectReconcilerService],
})
export class InterconnectContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly lifecycle: InterconnectLifecycleService,
    private readonly reconciler: InterconnectReconcilerService,
    private readonly collectService: InterconnectCollectService,
    private readonly addonsRepository: AddonsRepository,
    private readonly topology: InterconnectTopologyService,
  ) {}

  onModuleInit(): void {
    // dic-* interfaces are listed with their owner in the Network Manager tab (no hard import there).
    registerNetworkInterfaceOwner(INTERCONNECT_INTERFACE_PREFIX, INTERCONNECT_MODULE_KEY, INTERCONNECT_DISPLAY_NAME);
    registerHostPortClaims(INTERCONNECT_MODULE_KEY, async (itemId) => await this.topology.portClaims(itemId));
    registerHostTunnels(INTERCONNECT_MODULE_KEY, async (itemId) => await this.topology.tunnels(itemId));

    for (const module of createBuiltinAddonModules({
      lifecycle: this.lifecycle,
      reconciler: this.reconciler,
      collectService: this.collectService,
      readConfigDefaults: async (addonId: string) =>
        (await this.addonsRepository.findById(addonId))?.configDefaultValues ?? null,
    })) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const INTERCONNECT_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: INTERCONNECT_CONTRIBUTOR_KEY,
  nestModule: InterconnectContributorModule,
};
