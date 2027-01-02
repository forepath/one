import { AppStoreAccessService } from '../services/app-store-access.service';
import { AppStoreEventsService } from '../services/app-store-events.service';
import { AppStoreInstallationViewsService } from '../services/app-store-installation-views.service';
import { AppStoreLifecycleService } from '../services/app-store-lifecycle.service';
import { AppStoreReportsService } from '../services/app-store-reports.service';
import { AppStoreHttpBindingsService } from '../services/planning/app-store-http-bindings.service';
import { AppStoreLeasesService } from '../services/planning/app-store-leases.service';
import { AppStorePlannerService } from '../services/planning/app-store-planner.service';
import { AppStorePortBindingsService } from '../services/planning/app-store-port-bindings.service';
import { AppStoreDeploymentService } from '../services/servers/app-store-deployment.service';
import { AppStoreExposureService } from '../services/servers/app-store-exposure.service';
import { AppStoreHostChecksService } from '../services/servers/app-store-host-checks.service';
import { AppStoreInstallationChecksService } from '../services/servers/app-store-installation-checks.service';
import { AppStoreInstallationsService } from '../services/servers/app-store-installations.service';
import { AppStoreOperationsService } from '../services/servers/app-store-operations.service';
import { AppStoreRemovalService } from '../services/servers/app-store-removal.service';
import { AppStoreServiceQueriesService } from '../services/servers/app-store-service-queries.service';
import { AppStoreSwarmEntryFollowerService } from '../services/swarm-operations/app-store-swarm-entry-follower.service';
import { AppStoreSwarmOperationsService } from '../services/swarm-operations/app-store-swarm-operations.service';
import { AppStoreSwarmProgressService } from '../services/swarm-operations/app-store-swarm-progress.service';
import { AppStoreSwarmRemovalService } from '../services/swarm-operations/app-store-swarm-removal.service';
import { AppStoreSwarmRollbackService } from '../services/swarm-operations/app-store-swarm-rollback.service';
import { AppStoreSwarmRolloutService } from '../services/swarm-operations/app-store-swarm-rollout.service';
import { AppStoreSwarmStacksService } from '../services/swarm-operations/app-store-swarm-stacks.service';
import { AppStoreSwarmStatusService } from '../services/swarm-operations/app-store-swarm-status.service';
import { AppStoreSwarmAccessService } from '../services/swarms/app-store-swarm-access.service';
import { AppStoreSwarmInstallationsService } from '../services/swarms/app-store-swarm-installations.service';
import { AppStoreSwarmQueriesService } from '../services/swarms/app-store-swarm-queries.service';
import { AppStoreSwarmRequestsService } from '../services/swarms/app-store-swarm-requests.service';
import { AppStoreWebEntryMovesService } from '../services/swarms/app-store-web-entry-moves.service';
import { AppStoreWebCleanupsService } from '../services/web-entry/app-store-web-cleanups.service';
import { AppStoreWebEntryService } from '../services/web-entry/app-store-web-entry.service';
import { AppStoreWebNamesService } from '../services/web-entry/app-store-web-names.service';

/** Everything that works with installations. */
export const STORE_SERVICES = [
  AppStoreAccessService,
  AppStoreDeploymentService,
  AppStoreEventsService,
  AppStoreExposureService,
  AppStoreHostChecksService,
  AppStoreHttpBindingsService,
  AppStoreInstallationChecksService,
  AppStoreInstallationViewsService,
  AppStoreInstallationsService,
  AppStoreLeasesService,
  AppStoreLifecycleService,
  AppStoreOperationsService,
  AppStorePlannerService,
  AppStorePortBindingsService,
  AppStoreRemovalService,
  AppStoreReportsService,
  AppStoreServiceQueriesService,
  AppStoreSwarmAccessService,
  AppStoreSwarmEntryFollowerService,
  AppStoreSwarmInstallationsService,
  AppStoreSwarmOperationsService,
  AppStoreSwarmProgressService,
  AppStoreSwarmQueriesService,
  AppStoreSwarmRemovalService,
  AppStoreSwarmRequestsService,
  AppStoreSwarmRollbackService,
  AppStoreSwarmRolloutService,
  AppStoreSwarmStacksService,
  AppStoreSwarmStatusService,
  AppStoreWebCleanupsService,
  AppStoreWebEntryMovesService,
  AppStoreWebEntryService,
  AppStoreWebNamesService,
];
