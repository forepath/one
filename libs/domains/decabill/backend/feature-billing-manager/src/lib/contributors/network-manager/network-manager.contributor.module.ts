import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AddonEntity } from '../../entities/addon.entity';
import { BillingAuditLogEntity } from '../../entities/billing-audit-log.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { AddonsRepository } from '../../repositories/addons.repository';
import { BillingAuditLogsRepository } from '../../repositories/billing-audit-logs.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { NETWORK_MANAGER_MODULE_KEY } from './constants/network-manager.constants';
import { AdminNetworkManagerController } from './controllers/admin-network-manager.controller';
import { NetworkManagerController } from './controllers/network-manager.controller';
import { NetworkManagerChangeEntity } from './entities/network-manager-change.entity';
import { NetworkManagerEntryEntity } from './entities/network-manager-entry.entity';
import { NetworkManagerRuleEntity } from './entities/network-manager-rule.entity';
import { NetworkManagerSummaryEntity } from './entities/network-manager-summary.entity';
import { NetworkManagerChangesRepository } from './repositories/network-manager-changes.repository';
import { NetworkManagerEntriesRepository } from './repositories/network-manager-entries.repository';
import { NetworkManagerRulesRepository } from './repositories/network-manager-rules.repository';
import { NetworkManagerSummariesRepository } from './repositories/network-manager-summaries.repository';
import { NetworkManagerCollectService } from './services/network-manager-collect.service';
import { NetworkManagerHostService } from './services/network-manager-host.service';
import { NetworkManagerModuleApi } from './services/network-manager-module-api.service';
import { NetworkManagerService } from './services/network-manager.service';

export const NETWORK_MANAGER_CONTRIBUTOR_KEY = NETWORK_MANAGER_MODULE_KEY;

/**
 * Network Manager add-on contributor: firewall, interfaces, routes, forwarding and NAT of a service's server (API,
 * entities, collect job and the add-on module). Host access goes through the global NodeExecutionService. Other
 * modules import this module and inject {@link NetworkManagerModuleApi} for owned rows and readiness.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      SubscriptionAddonEntity,
      ServicePlanEntity,
      AddonEntity,
      BillingAuditLogEntity,
      NetworkManagerSummaryEntity,
      NetworkManagerRuleEntity,
      NetworkManagerEntryEntity,
      NetworkManagerChangeEntity,
    ]),
  ],
  controllers: [NetworkManagerController, AdminNetworkManagerController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    ServicePlansRepository,
    AddonsRepository,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    NetworkManagerSummariesRepository,
    NetworkManagerRulesRepository,
    NetworkManagerEntriesRepository,
    NetworkManagerChangesRepository,
    NetworkManagerHostService,
    NetworkManagerService,
    NetworkManagerCollectService,
    NetworkManagerModuleApi,
  ],
  // NetworkManagerModuleApi: internal API for other add-on modules (owned rows, readiness, detection).
  exports: [NetworkManagerService, NetworkManagerModuleApi],
})
export class NetworkManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly networkManager: NetworkManagerService,
    private readonly collectService: NetworkManagerCollectService,
    private readonly summariesRepository: NetworkManagerSummariesRepository,
    private readonly addonsRepository: AddonsRepository,
  ) {}

  onModuleInit(): void {
    const deps = {
      networkManager: this.networkManager,
      collectService: this.collectService,
      summariesRepository: this.summariesRepository,
      readConfigDefaults: async (addonId: string) =>
        (await this.addonsRepository.findById(addonId))?.configDefaultValues ?? null,
    };

    for (const module of createBuiltinAddonModules(deps)) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const NETWORK_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: NETWORK_MANAGER_CONTRIBUTOR_KEY,
  nestModule: NetworkManagerContributorModule,
};
