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
import { UPDATE_MANAGER_MODULE_KEY } from './constants/update-manager.constants';
import { AdminUpdateManagerController } from './controllers/admin-update-manager.controller';
import { UpdateManagerController } from './controllers/update-manager.controller';
import { UpdateManagerRunEntity } from './entities/update-manager-run.entity';
import { UpdateManagerSummaryEntity } from './entities/update-manager-summary.entity';
import { UpdateManagerRunsRepository } from './repositories/update-manager-runs.repository';
import { UpdateManagerSummariesRepository } from './repositories/update-manager-summaries.repository';
import { UpdateManagerCollectService } from './services/update-manager-collect.service';
import { UpdateManagerService } from './services/update-manager.service';

export const UPDATE_MANAGER_CONTRIBUTOR_KEY = UPDATE_MANAGER_MODULE_KEY;

/**
 * Update Manager add-on contributor: customer / admin API, run tracking, collect jobs and the add-on module. Host
 * commands go through the global NodeExecutionService (node agent first, SSH as fallback).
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
      UpdateManagerSummaryEntity,
      UpdateManagerRunEntity,
    ]),
  ],
  controllers: [UpdateManagerController, AdminUpdateManagerController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    ServicePlansRepository,
    AddonsRepository,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    UpdateManagerSummariesRepository,
    UpdateManagerRunsRepository,
    UpdateManagerService,
    UpdateManagerCollectService,
  ],
  exports: [UpdateManagerService, UpdateManagerCollectService],
})
export class UpdateManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly updateManager: UpdateManagerService,
    private readonly collectService: UpdateManagerCollectService,
  ) {}

  onModuleInit(): void {
    for (const module of createBuiltinAddonModules({
      updateManager: this.updateManager,
      collectService: this.collectService,
    })) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const UPDATE_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: UPDATE_MANAGER_CONTRIBUTOR_KEY,
  nestModule: UpdateManagerContributorModule,
};
