import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PortClaimsService } from '../../contributor-host/port-claims.service';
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
import { InterconnectContributorModule } from '../interconnect/interconnect.contributor.module';
import { registerInterconnectUseRelease } from '../interconnect/utils/interconnect-use-release.utils';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { CONTAINER_MANAGER_MODULE_KEY } from './constants/container-manager.constants';
import { AdminContainerManagerController } from './controllers/admin-container-manager.controller';
import { AdminContainerSwarmsController } from './controllers/admin-container-swarms.controller';
import { ContainerManagerController } from './controllers/container-manager.controller';
import { ContainerSwarmsController } from './controllers/container-swarms.controller';
import { ContainerComposeProjectEntity } from './entities/container-compose-project.entity';
import { ContainerStatsSampleEntity } from './entities/container-stats-sample.entity';
import { ContainerStatsSummaryEntity } from './entities/container-stats-summary.entity';
import { ContainerSwarmChangeEntity } from './entities/container-swarm-change.entity';
import { ContainerSwarmNodeEntity } from './entities/container-swarm-node.entity';
import { ContainerSwarmStackEntity } from './entities/container-swarm-stack.entity';
import { ContainerSwarmVolumeCopyEntity } from './entities/container-swarm-volume-copy.entity';
import { ContainerSwarmVolumeEntity } from './entities/container-swarm-volume.entity';
import { ContainerSwarmEntity } from './entities/container-swarm.entity';
import { ContainerComposeProjectsRepository } from './repositories/container-compose-projects.repository';
import { ContainerServicesRepository } from './repositories/container-services.repository';
import { ContainerStatsSamplesRepository } from './repositories/container-stats-samples.repository';
import { ContainerStatsSummariesRepository } from './repositories/container-stats-summaries.repository';
import { ContainerSwarmChangesRepository } from './repositories/container-swarm-changes.repository';
import { ContainerSwarmNodesRepository } from './repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from './repositories/container-swarm-stacks.repository';
import { ContainerSwarmVolumesRepository } from './repositories/container-swarm-volumes.repository';
import { ContainerSwarmsRepository } from './repositories/container-swarms.repository';
import { ContainerAlertDatasetsService } from './services/container-alert-datasets.service';
import { ContainerComposeFilesService } from './services/container-compose-files.service';
import { ContainerManagerCollectService } from './services/container-manager-collect.service';
import { ContainerManagerComposeService } from './services/container-manager-compose.service';
import { ContainerManagerDockerService } from './services/container-manager-docker.service';
import { ContainerManagerModuleApi } from './services/container-manager-module-api.service';
import { ContainerManagerService } from './services/container-manager.service';
import { ContainerSwarmEventsService } from './services/container-swarm-events.service';
import { ContainerSwarmModuleApi } from './services/container-swarm-module-api.service';
import { ContainerSwarmReconcilerService } from './services/container-swarm-reconciler.service';
import { ContainerSwarmRecoveryService } from './services/container-swarm-recovery.service';
import { ContainerSwarmServersService } from './services/container-swarm-servers.service';
import { ContainerSwarmStackPreparationService } from './services/container-swarm-stack-preparation.service';
import { ContainerSwarmStorageService } from './services/container-swarm-storage.service';
import { ContainerSwarmVolumeHostsService } from './services/container-swarm-volume-hosts.service';
import { ContainerSwarmVolumesService } from './services/container-swarm-volumes.service';
import { ContainerSwarmWorkloadsService } from './services/container-swarm-workloads.service';
import { ContainerSwarmsService } from './services/container-swarms.service';

export const CONTAINER_MANAGER_CONTRIBUTOR_KEY = 'container-manager';

@Module({
  imports: [
    InterconnectContributorModule,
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
      ContainerSwarmEntity,
      ContainerSwarmNodeEntity,
      ContainerSwarmStackEntity,
      ContainerSwarmChangeEntity,
      ContainerSwarmVolumeEntity,
      ContainerSwarmVolumeCopyEntity,
    ]),
  ],
  controllers: [
    ContainerManagerController,
    AdminContainerManagerController,
    ContainerSwarmsController,
    AdminContainerSwarmsController,
  ],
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
    ContainerComposeFilesService,
    ContainerManagerComposeService,
    ContainerManagerDockerService,
    ContainerStatsSummariesRepository,
    ContainerManagerService,
    ContainerManagerCollectService,
    ContainerManagerModuleApi,
    ContainerServicesRepository,
    ContainerAlertDatasetsService,
    ContainerSwarmsRepository,
    ContainerSwarmNodesRepository,
    ContainerSwarmStacksRepository,
    ContainerSwarmChangesRepository,
    ContainerSwarmVolumesRepository,
    ContainerSwarmServersService,
    ContainerSwarmEventsService,
    ContainerSwarmVolumeHostsService,
    ContainerSwarmVolumesService,
    ContainerSwarmStackPreparationService,
    ContainerSwarmRecoveryService,
    ContainerSwarmStorageService,
    ContainerSwarmReconcilerService,
    ContainerSwarmsService,
    ContainerSwarmWorkloadsService,
    ContainerSwarmModuleApi,
  ],
  exports: [
    ContainerManagerService,
    ContainerManagerCollectService,
    ContainerManagerModuleApi,
    ContainerSwarmModuleApi,
  ],
})
export class ContainerManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly collectService: ContainerManagerCollectService,
    private readonly summariesRepository: ContainerStatsSummariesRepository,
    private readonly dockerService: ContainerManagerDockerService,
    private readonly containerManagerService: ContainerManagerService,
    private readonly swarms: ContainerSwarmsService,
    private readonly swarmReconciler: ContainerSwarmReconcilerService,
    private readonly alertDatasets: ContainerAlertDatasetsService,
    private readonly portClaims: PortClaimsService,
  ) {}

  onModuleInit(): void {
    this.portClaims.register(CONTAINER_MANAGER_MODULE_KEY, {
      listPortClaims: async (serviceId) => await this.swarms.portClaims(serviceId),
    });

    registerInterconnectUseRelease(CONTAINER_MANAGER_MODULE_KEY, (itemId) =>
      this.swarmReconciler.leaveForTeardown(itemId),
    );

    const deps = {
      collectService: this.collectService,
      summariesRepository: this.summariesRepository,
      dockerService: this.dockerService,
      swarms: this.swarms,
      swarmReconciler: this.swarmReconciler,
      alertDatasets: this.alertDatasets,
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
