import { APPLICATION_STORE_API } from '@decabill/application-store-api';
import { CONTAINER_MANAGER_API, CONTAINER_PROJECT_OWNERS } from '@decabill/container-manager-api';
import { DNS_MANAGER_API } from '@decabill/dns-manager-api';
import { NETWORK_MANAGER_API } from '@decabill/network-manager-api';
import {
  addon,
  defineDecabillContributor,
  navigationEntry,
  onSameService,
  portClaims,
  quickSearch,
  serviceConditions,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job, provideApi } from '@forepath/shared/backend/util-contributors';

import { APP_STORE_CONDITIONS } from './constants/application-store-conditions.constants';
import { APP_STORE_PAGES } from './constants/application-store-pages.constants';
import {
  APP_STORE_COLLECT_JOB,
  APP_STORE_DISPLAY_NAME,
  APP_STORE_MODULE_KEY,
  APP_STORE_RECONCILE_JOB,
  APP_STORE_SYNC_CHECK_INTERVAL_MS,
  APP_STORE_SYNC_JOB,
  APP_STORE_TAB_ID,
} from './constants/application-store.constants';
import { APP_STORE_SCOPES } from './constants/application-store.scopes';
import { APP_STORE_SETTINGS } from './constants/application-store.settings';
import { AppStorePortsProvider } from './contributions/app-store-ports.provider';
import { AppStoreProjectsProvider } from './contributions/app-store-projects.provider';
import { ApplicationStoreAddon } from './contributions/application-store.addon';
import { APP_STORE_QUICK_SEARCH } from './contributions/application-store.quick-search';
import { ApplicationStoreSummary } from './contributions/application-store.summary';
import { AdminApplicationStoreServiceController } from './controllers/admin-application-store-service.controller';
import { AdminApplicationStoreController } from './controllers/admin-application-store.controller';
import { ApplicationStoreServiceController } from './controllers/application-store-service.controller';
import { ApplicationStoreController } from './controllers/application-store.controller';
import { AppStoreInstallationEntity } from './entities/app-store-installation.entity';
import { AppStoreOperationEntity } from './entities/app-store-operation.entity';
import { AppStoreRepositoryEntity } from './entities/app-store-repository.entity';
import { AppStoreTemplateVersionEntity } from './entities/app-store-template-version.entity';
import { AppStoreWebCleanupEntity } from './entities/app-store-web-cleanup.entity';
import { AppStoreWebEntryEntity } from './entities/app-store-web-entry.entity';
import { AppStoreWebNameEntity } from './entities/app-store-web-name.entity';
import { APP_STORE_EVENTS } from './events/application-store.events';
import { ApplicationStoreCollectJob } from './jobs/application-store-collect.job';
import { ApplicationStoreReconcileJob } from './jobs/application-store-reconcile.job';
import { ApplicationStoreSyncJob } from './jobs/application-store-sync.job';
import { AppStoreInstallationsRepository } from './repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from './repositories/app-store-operations.repository';
import { AppStoreRepositoriesRepository } from './repositories/app-store-repositories.repository';
import { AppStoreSwarmChangesRepository } from './repositories/app-store-swarm-changes.repository';
import { AppStoreTemplateVersionsRepository } from './repositories/app-store-template-versions.repository';
import { AppStoreWebCleanupsRepository } from './repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from './repositories/app-store-web-entries.repository';
import { AppStoreAccessService } from './services/app-store-access.service';
import { AppStoreApiService } from './services/app-store-api.service';
import { AppStoreEventsService } from './services/app-store-events.service';
import { AppStoreInstallationViewsService } from './services/app-store-installation-views.service';
import { AppStoreLifecycleService } from './services/app-store-lifecycle.service';
import { AppStoreReportsService } from './services/app-store-reports.service';
import { AppStoreCatalogService } from './services/catalog/app-store-catalog.service';
import { AppStoreGitService } from './services/catalog/app-store-git.service';
import { AppStoreRepositoriesService } from './services/catalog/app-store-repositories.service';
import { AppStoreSyncService } from './services/catalog/app-store-sync.service';
import { AppStoreHostOptionsService } from './services/planning/app-store-host-options.service';
import { AppStoreHttpBindingsService } from './services/planning/app-store-http-bindings.service';
import { AppStoreLeasesService } from './services/planning/app-store-leases.service';
import { AppStorePlannerService } from './services/planning/app-store-planner.service';
import { AppStorePortBindingsService } from './services/planning/app-store-port-bindings.service';
import { AppStoreDeploymentService } from './services/servers/app-store-deployment.service';
import { AppStoreExposureService } from './services/servers/app-store-exposure.service';
import { AppStoreHostChecksService } from './services/servers/app-store-host-checks.service';
import { AppStoreInstallationChecksService } from './services/servers/app-store-installation-checks.service';
import { AppStoreInstallationsService } from './services/servers/app-store-installations.service';
import { AppStoreOperationsService } from './services/servers/app-store-operations.service';
import { AppStoreRemovalService } from './services/servers/app-store-removal.service';
import { AppStoreServiceQueriesService } from './services/servers/app-store-service-queries.service';
import { AppStoreSwarmEntryFollowerService } from './services/swarm-operations/app-store-swarm-entry-follower.service';
import { AppStoreSwarmOperationsService } from './services/swarm-operations/app-store-swarm-operations.service';
import { AppStoreSwarmProgressService } from './services/swarm-operations/app-store-swarm-progress.service';
import { AppStoreSwarmRemovalService } from './services/swarm-operations/app-store-swarm-removal.service';
import { AppStoreSwarmRollbackService } from './services/swarm-operations/app-store-swarm-rollback.service';
import { AppStoreSwarmRolloutService } from './services/swarm-operations/app-store-swarm-rollout.service';
import { AppStoreSwarmStacksService } from './services/swarm-operations/app-store-swarm-stacks.service';
import { AppStoreSwarmStatusService } from './services/swarm-operations/app-store-swarm-status.service';
import { AppStoreSwarmAccessService } from './services/swarms/app-store-swarm-access.service';
import { AppStoreSwarmInstallationsService } from './services/swarms/app-store-swarm-installations.service';
import { AppStoreSwarmQueriesService } from './services/swarms/app-store-swarm-queries.service';
import { AppStoreSwarmRequestsService } from './services/swarms/app-store-swarm-requests.service';
import { AppStoreWebEntryMovesService } from './services/swarms/app-store-web-entry-moves.service';
import { AppStoreWebCleanupsService } from './services/web-entry/app-store-web-cleanups.service';
import { AppStoreWebEntryService } from './services/web-entry/app-store-web-entry.service';
import { AppStoreWebNamesService } from './services/web-entry/app-store-web-names.service';

export default defineDecabillContributor({
  key: APP_STORE_MODULE_KEY,
  family: 'addon',
  displayName: APP_STORE_DISPLAY_NAME,
  apiVersion: 1,
  // Containers deploys the projects; Network knows the addresses of the server and opens public ports.
  requires: [onSameService(CONTAINER_MANAGER_API), onSameService(NETWORK_MANAGER_API)],
  optional: [onSameService(DNS_MANAGER_API)],
  settings: APP_STORE_SETTINGS,
  scopes: APP_STORE_SCOPES,
  events: APP_STORE_EVENTS,
  entities: [
    AppStoreInstallationEntity,
    AppStoreOperationEntity,
    AppStoreRepositoryEntity,
    AppStoreTemplateVersionEntity,
    AppStoreWebCleanupEntity,
    AppStoreWebEntryEntity,
    AppStoreWebNameEntity,
  ],
  controllers: [
    AdminApplicationStoreServiceController,
    AdminApplicationStoreController,
    ApplicationStoreServiceController,
    ApplicationStoreController,
  ],
  providers: [
    AppStoreInstallationsRepository,
    AppStoreOperationsRepository,
    AppStoreRepositoriesRepository,
    AppStoreSwarmChangesRepository,
    AppStoreTemplateVersionsRepository,
    AppStoreWebCleanupsRepository,
    AppStoreWebEntriesRepository,
    AppStoreAccessService,
    AppStoreApiService,
    AppStoreEventsService,
    AppStoreInstallationViewsService,
    AppStoreLifecycleService,
    AppStoreReportsService,
    AppStoreCatalogService,
    AppStoreGitService,
    AppStoreRepositoriesService,
    AppStoreSyncService,
    AppStoreHostOptionsService,
    AppStoreHttpBindingsService,
    AppStoreLeasesService,
    AppStorePlannerService,
    AppStorePortBindingsService,
    AppStoreDeploymentService,
    AppStoreExposureService,
    AppStoreHostChecksService,
    AppStoreInstallationChecksService,
    AppStoreInstallationsService,
    AppStoreOperationsService,
    AppStoreRemovalService,
    AppStoreServiceQueriesService,
    AppStoreSwarmEntryFollowerService,
    AppStoreSwarmOperationsService,
    AppStoreSwarmProgressService,
    AppStoreSwarmRemovalService,
    AppStoreSwarmRollbackService,
    AppStoreSwarmRolloutService,
    AppStoreSwarmStacksService,
    AppStoreSwarmStatusService,
    AppStoreSwarmAccessService,
    AppStoreSwarmInstallationsService,
    AppStoreSwarmQueriesService,
    AppStoreSwarmRequestsService,
    AppStoreWebEntryMovesService,
    AppStoreWebCleanupsService,
    AppStoreWebEntryService,
    AppStoreWebNamesService,
  ],
  provides: [provideApi(APPLICATION_STORE_API, AppStoreApiService)],
  jobs: [
    // Repositories are refreshed per their own interval; the job only checks what is due.
    job(APP_STORE_SYNC_JOB, { every: () => APP_STORE_SYNC_CHECK_INTERVAL_MS, run: ApplicationStoreSyncJob }),
    job(APP_STORE_RECONCILE_JOB, {
      every: () => APP_STORE_SETTINGS.values.reconcileIntervalMs,
      run: ApplicationStoreReconcileJob,
    }),
    job(APP_STORE_COLLECT_JOB, {
      every: () => APP_STORE_SETTINGS.values.collectIntervalMs,
      run: ApplicationStoreCollectJob,
    }),
  ],
  contributes: [
    addon(ApplicationStoreAddon),
    serviceTab({ id: APP_STORE_TAB_ID, label: 'Applications', order: 105 }),
    ...APP_STORE_PAGES.map((page) => navigationEntry(page)),
    ...APP_STORE_QUICK_SEARCH.map((source) => quickSearch(source)),
    serviceSummary(ApplicationStoreSummary),
    serviceConditions(APP_STORE_CONDITIONS),
    portClaims(AppStorePortsProvider),
    CONTAINER_PROJECT_OWNERS(AppStoreProjectsProvider),
  ],
});
