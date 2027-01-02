import {
  addon,
  alertRules,
  defineDecabillContributor,
  serviceConditions,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job } from '@forepath/shared/backend/util-contributors';

import { UPDATE_MANAGER_ALERT_RULES } from './constants/update-manager-alert-rules.constants';
import { UPDATE_MANAGER_CONDITIONS } from './constants/update-manager-conditions.constants';
import { UPDATE_MANAGER_MODULE_KEY, UPDATE_MANAGER_TAB_ID } from './constants/update-manager.constants';
import { UPDATE_MANAGER_SCOPES } from './constants/update-manager.scopes';
import { UPDATE_MANAGER_SETTINGS } from './constants/update-manager.settings';
import { UpdateManagerAddon } from './contributions/update-manager.addon';
import { UpdateManagerSummary } from './contributions/update-manager.summary';
import { AdminUpdateManagerController } from './controllers/admin-update-manager.controller';
import { UpdateManagerController } from './controllers/update-manager.controller';
import { UpdateManagerRunEntity } from './entities/update-manager-run.entity';
import { UpdateManagerSummaryEntity } from './entities/update-manager-summary.entity';
import { UPDATE_MANAGER_EVENTS } from './events/update-manager.events';
import { UpdateManagerCheckJob } from './jobs/update-manager-check.job';
import { UpdateManagerSyncRunsJob } from './jobs/update-manager-sync-runs.job';
import { UpdateManagerRunsRepository } from './repositories/update-manager-runs.repository';
import { UpdateManagerSummariesRepository } from './repositories/update-manager-summaries.repository';
import { UpdateManagerAccessService } from './services/update-manager-access.service';
import { UpdateManagerFailuresService } from './services/update-manager-failures.service';
import { UpdateManagerHostService } from './services/update-manager-host.service';
import { UpdateManagerRunSpecsService } from './services/update-manager-run-specs.service';
import { UpdateManagerRunsService } from './services/update-manager-runs.service';
import { UpdateManagerSetupService } from './services/update-manager-setup.service';
import { UpdateManagerStatusService } from './services/update-manager-status.service';
import { UpdateManagerService } from './services/update-manager.service';

/** Tasks end within minutes, so they are looked at every minute. */
const SYNC_RUNS_INTERVAL_MS = 60_000;

export default defineDecabillContributor({
  key: UPDATE_MANAGER_MODULE_KEY,
  family: 'addon',
  displayName: 'Updates',
  apiVersion: 1,
  settings: UPDATE_MANAGER_SETTINGS,
  scopes: UPDATE_MANAGER_SCOPES,
  events: UPDATE_MANAGER_EVENTS,
  entities: [UpdateManagerSummaryEntity, UpdateManagerRunEntity],
  controllers: [UpdateManagerController, AdminUpdateManagerController],
  providers: [
    UpdateManagerSummariesRepository,
    UpdateManagerRunsRepository,
    UpdateManagerHostService,
    UpdateManagerAccessService,
    UpdateManagerFailuresService,
    UpdateManagerStatusService,
    UpdateManagerRunSpecsService,
    UpdateManagerRunsService,
    UpdateManagerSetupService,
    UpdateManagerService,
  ],
  jobs: [
    job('check-updates', { every: () => UPDATE_MANAGER_SETTINGS.values.checkIntervalMs, run: UpdateManagerCheckJob }),
    job('sync-runs', { every: () => SYNC_RUNS_INTERVAL_MS, run: UpdateManagerSyncRunsJob }),
  ],
  contributes: [
    addon(UpdateManagerAddon),
    serviceTab({ id: UPDATE_MANAGER_TAB_ID, label: 'Updates', order: 130 }),
    serviceSummary(UpdateManagerSummary),
    alertRules(UPDATE_MANAGER_ALERT_RULES),
    serviceConditions(UPDATE_MANAGER_CONDITIONS),
  ],
});
