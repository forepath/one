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
import { AdminContainerManagerController } from './controllers/admin-container-manager.controller';
import { ContainerManagerController } from './controllers/container-manager.controller';
import { ContainerComposeProjectEntity } from './entities/container-compose-project.entity';
import { ContainerStatsSampleEntity } from './entities/container-stats-sample.entity';
import { ContainerStatsSummaryEntity } from './entities/container-stats-summary.entity';
import { ContainerComposeProjectsRepository } from './repositories/container-compose-projects.repository';
import { ContainerStatsSamplesRepository } from './repositories/container-stats-samples.repository';
import { ContainerStatsSummariesRepository } from './repositories/container-stats-summaries.repository';
import { ContainerManagerCatalogService } from './services/container-manager-catalog.service';
import { ContainerManagerCollectService } from './services/container-manager-collect.service';
import { ContainerManagerComposeService } from './services/container-manager-compose.service';
import { ContainerManagerDockerService } from './services/container-manager-docker.service';
import { ContainerManagerService } from './services/container-manager.service';

export const CONTAINER_MANAGER_CONTRIBUTOR_KEY = 'container-manager';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      SubscriptionAddonEntity,
      ServicePlanEntity,
      AddonEntity,
      BillingAuditLogEntity,
      ContainerStatsSampleEntity,
      ContainerComposeProjectEntity,
      ContainerStatsSummaryEntity,
    ]),
  ],
  controllers: [ContainerManagerController, AdminContainerManagerController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    ServicePlansRepository,
    AddonsRepository,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    ContainerStatsSamplesRepository,
    ContainerComposeProjectsRepository,
    ContainerManagerComposeService,
    ContainerManagerDockerService,
    ContainerStatsSummariesRepository,
    ContainerManagerService,
    ContainerManagerCollectService,
    ContainerManagerCatalogService,
  ],
  exports: [ContainerManagerService, ContainerManagerCollectService, ContainerManagerCatalogService],
})
export class ContainerManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly collectService: ContainerManagerCollectService,
    private readonly summariesRepository: ContainerStatsSummariesRepository,
    private readonly catalogService: ContainerManagerCatalogService,
    private readonly dockerService: ContainerManagerDockerService,
    private readonly containerManagerService: ContainerManagerService,
  ) {}

  onModuleInit(): void {
    const deps = {
      collectService: this.collectService,
      summariesRepository: this.summariesRepository,
      catalogService: this.catalogService,
      dockerService: this.dockerService,
      onDockerFailure: (subscriptionId: string, itemId: string, error: unknown) =>
        this.containerManagerService.notifyCollectionFailed(subscriptionId, itemId, error),
    };

    for (const module of createBuiltinAddonModules(deps)) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const CONTAINER_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: CONTAINER_MANAGER_CONTRIBUTOR_KEY,
  nestModule: ContainerManagerContributorModule,
};
