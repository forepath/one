import { CONTAINER_MANAGER_API, CONTAINER_MANAGER_MODULE_KEY } from '@decabill/container-manager-api';
import { INTERCONNECT_API, INTERCONNECT_USE_RELEASES } from '@decabill/interconnect-api';
import {
  addon,
  alertDatasets,
  alertRules,
  defineDecabillContributor,
  navigationEntry,
  onSameService,
  portClaims,
  quickSearch,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job, provideApi } from '@forepath/shared/backend/util-contributors';

import { CONTAINER_MANAGER_SETTINGS } from './constants/container-manager.settings';
import { CONTAINER_SWARM_ALERT_RULES } from './constants/container-swarm-alert-rules.constants';
import { SWARM_RECONCILE_JOB } from './constants/container-swarm.constants';
import { AdminSwarmsNavigation } from './contributions/admin-swarms.navigation';
import { ContainerManagerPortsProvider } from './contributions/container-manager-ports.provider';
import { ContainerManagerAddon } from './contributions/container-manager.addon';
import { ContainerManagerDatasets } from './contributions/container-manager.datasets';
import { CONTAINER_QUICK_SEARCH } from './contributions/container-manager.quick-search';
import { ContainerManagerSummary } from './contributions/container-manager.summary';
import { ContainerSwarmReleaseProvider } from './contributions/container-swarm-release.provider';
import { CustomerSwarmsNavigation } from './contributions/customer-swarms.navigation';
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
import { ContainerManagerCollectJob } from './jobs/container-manager-collect.job';
import { ContainerSwarmReconcileJob } from './jobs/container-swarm-reconcile.job';
import { ContainerComposeProjectsRepository } from './repositories/container-compose-projects.repository';
import { ContainerStatsSamplesRepository } from './repositories/container-stats-samples.repository';
import { ContainerStatsSummariesRepository } from './repositories/container-stats-summaries.repository';
import { ContainerSwarmChangesRepository } from './repositories/container-swarm-changes.repository';
import { ContainerSwarmNodesRepository } from './repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from './repositories/container-swarm-stacks.repository';
import { ContainerSwarmVolumesRepository } from './repositories/container-swarm-volumes.repository';
import { ContainerSwarmsRepository } from './repositories/container-swarms.repository';
import { ContainerHostsApiService } from './services/api/container-hosts-api.service';
import { ContainerManagerApiService } from './services/api/container-manager-api.service';
import { ContainerProjectsApiService } from './services/api/container-projects-api.service';
import { ContainerSwarmsApiService } from './services/api/container-swarms-api.service';
import { ContainerAccessService } from './services/hosts/container-access.service';
import { ContainerActionsService } from './services/hosts/container-actions.service';
import { ContainerDockerService } from './services/hosts/container-docker.service';
import { ContainerFailuresService } from './services/hosts/container-failures.service';
import { ContainerHostService } from './services/hosts/container-host.service';
import { ContainerOwnersService } from './services/hosts/container-owners.service';
import { ContainerResourcesService } from './services/hosts/container-resources.service';
import { ContainersService } from './services/hosts/containers.service';
import { ContainerComposeFilesService } from './services/projects/container-compose-files.service';
import { ContainerOwnedProjectsService } from './services/projects/container-owned-projects.service';
import { ContainerProjectHostService } from './services/projects/container-project-host.service';
import { ContainerProjectsService } from './services/projects/container-projects.service';
import { ContainerSwarmManagerCommandsService } from './services/stacks/container-swarm-manager-commands.service';
import { ContainerSwarmOwnedStacksService } from './services/stacks/container-swarm-owned-stacks.service';
import { ContainerSwarmStackChecksService } from './services/stacks/container-swarm-stack-checks.service';
import { ContainerSwarmStackDeployService } from './services/stacks/container-swarm-stack-deploy.service';
import { ContainerSwarmStackFilesService } from './services/stacks/container-swarm-stack-files.service';
import { ContainerSwarmStackPlacementService } from './services/stacks/container-swarm-stack-placement.service';
import { ContainerSwarmStackPreparationService } from './services/stacks/container-swarm-stack-preparation.service';
import { ContainerSwarmStackRowsService } from './services/stacks/container-swarm-stack-rows.service';
import { ContainerSwarmStackServicesService } from './services/stacks/container-swarm-stack-services.service';
import { ContainerSwarmStacksService } from './services/stacks/container-swarm-stacks.service';
import { ContainerSwarmAccessService } from './services/swarms/container-swarm-access.service';
import { ContainerSwarmEventsService } from './services/swarms/container-swarm-events.service';
import { ContainerSwarmJoiningService } from './services/swarms/container-swarm-joining.service';
import { ContainerSwarmLeaseService } from './services/swarms/container-swarm-lease.service';
import { ContainerSwarmLeavingService } from './services/swarms/container-swarm-leaving.service';
import { ContainerSwarmLifecycleService } from './services/swarms/container-swarm-lifecycle.service';
import { ContainerSwarmManagersService } from './services/swarms/container-swarm-managers.service';
import { ContainerSwarmNetworksService } from './services/swarms/container-swarm-networks.service';
import { ContainerSwarmNodeStateService } from './services/swarms/container-swarm-node-state.service';
import { ContainerSwarmNodeSyncService } from './services/swarms/container-swarm-node-sync.service';
import { ContainerSwarmNodesService } from './services/swarms/container-swarm-nodes.service';
import { ContainerSwarmPortsService } from './services/swarms/container-swarm-ports.service';
import { ContainerSwarmQueriesService } from './services/swarms/container-swarm-queries.service';
import { ContainerSwarmReconcilerService } from './services/swarms/container-swarm-reconciler.service';
import { ContainerSwarmRecoveryService } from './services/swarms/container-swarm-recovery.service';
import { ContainerSwarmRejoiningService } from './services/swarms/container-swarm-rejoining.service';
import { ContainerSwarmReturnWatchService } from './services/swarms/container-swarm-return-watch.service';
import { ContainerSwarmRolesService } from './services/swarms/container-swarm-roles.service';
import { ContainerSwarmScheduleService } from './services/swarms/container-swarm-schedule.service';
import { ContainerSwarmServersService } from './services/swarms/container-swarm-servers.service';
import { ContainerSwarmStartService } from './services/swarms/container-swarm-start.service';
import { ContainerSwarmTeardownService } from './services/swarms/container-swarm-teardown.service';
import { ContainerSwarmStoragePlanService } from './services/volumes/container-swarm-storage-plan.service';
import { ContainerSwarmVolumeActionsService } from './services/volumes/container-swarm-volume-actions.service';
import { ContainerSwarmVolumeAnswersService } from './services/volumes/container-swarm-volume-answers.service';
import { ContainerSwarmVolumeCopiesService } from './services/volumes/container-swarm-volume-copies.service';
import { ContainerSwarmVolumeDeletionsService } from './services/volumes/container-swarm-volume-deletions.service';
import { ContainerSwarmVolumeEffectsService } from './services/volumes/container-swarm-volume-effects.service';
import { ContainerSwarmVolumeHostsService } from './services/volumes/container-swarm-volume-hosts.service';
import { ContainerSwarmVolumeMovesService } from './services/volumes/container-swarm-volume-moves.service';
import { ContainerSwarmVolumePinsService } from './services/volumes/container-swarm-volume-pins.service';
import { ContainerSwarmVolumePlacementService } from './services/volumes/container-swarm-volume-placement.service';
import { ContainerSwarmVolumeQueriesService } from './services/volumes/container-swarm-volume-queries.service';
import { ContainerSwarmVolumeRemovalService } from './services/volumes/container-swarm-volume-removal.service';
import { ContainerSwarmVolumeReportService } from './services/volumes/container-swarm-volume-report.service';
import { ContainerSwarmVolumeStateService } from './services/volumes/container-swarm-volume-state.service';
import { ContainerSwarmVolumeTransferService } from './services/volumes/container-swarm-volume-transfer.service';
import { ContainerSwarmVolumesService } from './services/volumes/container-swarm-volumes.service';

const RECONCILE_INTERVAL_MS = 60_000;

export default defineDecabillContributor({
  key: CONTAINER_MANAGER_MODULE_KEY,
  family: 'addon',
  displayName: 'Containers',
  apiVersion: 1,
  settings: CONTAINER_MANAGER_SETTINGS,
  // Swarms run over an Interconnect network. Everything else works without it.
  optional: [onSameService(INTERCONNECT_API)],
  entities: [
    ContainerComposeProjectEntity,
    ContainerStatsSampleEntity,
    ContainerStatsSummaryEntity,
    ContainerSwarmChangeEntity,
    ContainerSwarmNodeEntity,
    ContainerSwarmStackEntity,
    ContainerSwarmVolumeCopyEntity,
    ContainerSwarmVolumeEntity,
    ContainerSwarmEntity,
  ],
  controllers: [
    AdminContainerManagerController,
    AdminContainerSwarmsController,
    ContainerManagerController,
    ContainerSwarmsController,
  ],
  providers: [
    ContainerComposeProjectsRepository,
    ContainerStatsSamplesRepository,
    ContainerStatsSummariesRepository,
    ContainerSwarmChangesRepository,
    ContainerSwarmNodesRepository,
    ContainerSwarmStacksRepository,
    ContainerSwarmVolumesRepository,
    ContainerSwarmsRepository,
    ContainerHostsApiService,
    ContainerManagerApiService,
    ContainerProjectsApiService,
    ContainerSwarmsApiService,
    ContainerAccessService,
    ContainerActionsService,
    ContainerDockerService,
    ContainerFailuresService,
    ContainerHostService,
    ContainerOwnersService,
    ContainerResourcesService,
    ContainersService,
    ContainerComposeFilesService,
    ContainerOwnedProjectsService,
    ContainerProjectHostService,
    ContainerProjectsService,
    ContainerSwarmManagerCommandsService,
    ContainerSwarmOwnedStacksService,
    ContainerSwarmStackChecksService,
    ContainerSwarmStackDeployService,
    ContainerSwarmStackFilesService,
    ContainerSwarmStackPlacementService,
    ContainerSwarmStackPreparationService,
    ContainerSwarmStackRowsService,
    ContainerSwarmStackServicesService,
    ContainerSwarmStacksService,
    ContainerSwarmAccessService,
    ContainerSwarmEventsService,
    ContainerSwarmJoiningService,
    ContainerSwarmLeaseService,
    ContainerSwarmLeavingService,
    ContainerSwarmLifecycleService,
    ContainerSwarmManagersService,
    ContainerSwarmNetworksService,
    ContainerSwarmNodeStateService,
    ContainerSwarmNodeSyncService,
    ContainerSwarmNodesService,
    ContainerSwarmPortsService,
    ContainerSwarmQueriesService,
    ContainerSwarmReconcilerService,
    ContainerSwarmRecoveryService,
    ContainerSwarmRejoiningService,
    ContainerSwarmReturnWatchService,
    ContainerSwarmRolesService,
    ContainerSwarmScheduleService,
    ContainerSwarmServersService,
    ContainerSwarmStartService,
    ContainerSwarmTeardownService,
    ContainerSwarmStoragePlanService,
    ContainerSwarmVolumeActionsService,
    ContainerSwarmVolumeAnswersService,
    ContainerSwarmVolumeCopiesService,
    ContainerSwarmVolumeDeletionsService,
    ContainerSwarmVolumeEffectsService,
    ContainerSwarmVolumeHostsService,
    ContainerSwarmVolumeMovesService,
    ContainerSwarmVolumePinsService,
    ContainerSwarmVolumePlacementService,
    ContainerSwarmVolumeQueriesService,
    ContainerSwarmVolumeRemovalService,
    ContainerSwarmVolumeReportService,
    ContainerSwarmVolumeStateService,
    ContainerSwarmVolumeTransferService,
    ContainerSwarmVolumesService,
  ],
  provides: [provideApi(CONTAINER_MANAGER_API, ContainerManagerApiService)],
  jobs: [
    job('collect-stats', {
      every: () => CONTAINER_MANAGER_SETTINGS.values.collectIntervalMs,
      run: ContainerManagerCollectJob,
    }),
    job(SWARM_RECONCILE_JOB, { every: () => RECONCILE_INTERVAL_MS, run: ContainerSwarmReconcileJob }),
  ],
  contributes: [
    addon(ContainerManagerAddon),
    serviceTab({ id: CONTAINER_MANAGER_MODULE_KEY, label: 'Containers', order: 100 }),
    navigationEntry(CustomerSwarmsNavigation),
    navigationEntry(AdminSwarmsNavigation),
    ...CONTAINER_QUICK_SEARCH.map((source) => quickSearch(source)),
    serviceSummary(ContainerManagerSummary),
    alertRules(CONTAINER_SWARM_ALERT_RULES),
    alertDatasets(ContainerManagerDatasets),
    portClaims(ContainerManagerPortsProvider),
    INTERCONNECT_USE_RELEASES(ContainerSwarmReleaseProvider),
  ],
});
