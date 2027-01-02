import { APPLICATION_STORE_API } from '@decabill/application-store-api';
import { CONTAINER_MANAGER_API } from '@decabill/container-manager-api';
import {
  addon,
  charts,
  defineDecabillContributor,
  navigationEntry,
  onSameService,
  quickSearch,
  serviceConditions,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job } from '@forepath/shared/backend/util-contributors';

import { BACKUP_CONDITIONS } from './constants/backup-conditions.constants';
import {
  BACKUP_DISPLAY_NAME,
  BACKUP_JOB,
  BACKUP_MODULE_KEY,
  BACKUP_TAB_ID,
} from './constants/backup-manager.constants';
import { BACKUP_SCOPES } from './constants/backup-manager.scopes';
import { BACKUP_SETTINGS } from './constants/backup-manager.settings';
import { BACKUP_PAGES } from './constants/backup-pages.constants';
import { BackupManagerAddon } from './contributions/backup-manager.addon';
import { BackupManagerCharts } from './contributions/backup-manager.charts';
import { BACKUP_QUICK_SEARCH } from './contributions/backup-manager.quick-search';
import { BackupManagerSummary } from './contributions/backup-manager.summary';
import { AdminBackupServiceController } from './controllers/admin-backup-service.controller';
import { AdminBackupsController } from './controllers/admin-backups.controller';
import { BackupServiceController } from './controllers/backup-service.controller';
import { BackupsController } from './controllers/backups.controller';
import { BackupPlanEntity } from './entities/backup-plan.entity';
import { BackupRestoreEntity } from './entities/backup-restore.entity';
import { BackupRunEntity } from './entities/backup-run.entity';
import { BackupSetEntity } from './entities/backup-set.entity';
import { BackupTargetEntity } from './entities/backup-target.entity';
import { BACKUP_EVENTS } from './events/backup-manager.events';
import { BackupRunnerJob } from './jobs/backup-runner.job';
import { BackupPlansRepository } from './repositories/backup-plans.repository';
import { BackupRestoresRepository } from './repositories/backup-restores.repository';
import { BackupRunsRepository } from './repositories/backup-runs.repository';
import { BackupSetsRepository } from './repositories/backup-sets.repository';
import { BackupTargetsRepository } from './repositories/backup-targets.repository';
import { BackupAccessService } from './services/backup-access.service';
import { BackupApplicationsService } from './services/backup-applications.service';
import { BackupEventsService } from './services/backup-events.service';
import { BackupHostService } from './services/backup-host.service';
import { BackupLifecycleService } from './services/backup-lifecycle.service';
import { BackupPlansService } from './services/backup-plans.service';
import { BackupRestoresService } from './services/backup-restores.service';
import { BackupRunsService } from './services/backup-runs.service';
import { BackupSetupService } from './services/backup-setup.service';
import { BackupStatisticsService } from './services/backup-statistics.service';
import { BackupTargetsService } from './services/backup-targets.service';
import { BackupHostTasksService } from './services/worker/backup-host-tasks.service';
import { BackupOverdueService } from './services/worker/backup-overdue.service';
import { BackupQueueService } from './services/worker/backup-queue.service';
import { BackupRemovalService } from './services/worker/backup-removal.service';
import { BackupRestoreFollowerService } from './services/worker/backup-restore-follower.service';
import { BackupRestoreResultsService } from './services/worker/backup-restore-results.service';
import { BackupRunFollowerService } from './services/worker/backup-run-follower.service';
import { BackupRunResultsService } from './services/worker/backup-run-results.service';
import { BackupRunnerService } from './services/worker/backup-runner.service';
import { BackupStartsService } from './services/worker/backup-starts.service';
import { BackupStorageService } from './services/worker/backup-storage.service';

export default defineDecabillContributor({
  key: BACKUP_MODULE_KEY,
  family: 'addon',
  displayName: BACKUP_DISPLAY_NAME,
  apiVersion: 1,
  optional: [onSameService(CONTAINER_MANAGER_API), onSameService(APPLICATION_STORE_API)],
  settings: BACKUP_SETTINGS,
  scopes: BACKUP_SCOPES,
  events: BACKUP_EVENTS,
  entities: [BackupPlanEntity, BackupRestoreEntity, BackupRunEntity, BackupSetEntity, BackupTargetEntity],
  controllers: [AdminBackupServiceController, AdminBackupsController, BackupServiceController, BackupsController],
  providers: [
    BackupPlansRepository,
    BackupRestoresRepository,
    BackupRunsRepository,
    BackupSetsRepository,
    BackupTargetsRepository,
    BackupAccessService,
    BackupApplicationsService,
    BackupEventsService,
    BackupHostService,
    BackupLifecycleService,
    BackupPlansService,
    BackupRestoresService,
    BackupRunsService,
    BackupSetupService,
    BackupStatisticsService,
    BackupTargetsService,
    BackupHostTasksService,
    BackupOverdueService,
    BackupQueueService,
    BackupRemovalService,
    BackupRestoreFollowerService,
    BackupRestoreResultsService,
    BackupRunFollowerService,
    BackupRunResultsService,
    BackupRunnerService,
    BackupStartsService,
    BackupStorageService,
  ],
  jobs: [job(BACKUP_JOB, { every: () => BACKUP_SETTINGS.values.intervalMs, run: BackupRunnerJob })],
  contributes: [
    addon(BackupManagerAddon),
    serviceTab({ id: BACKUP_TAB_ID, label: BACKUP_DISPLAY_NAME, order: 115 }),
    ...BACKUP_PAGES.map((page) => navigationEntry(page)),
    ...BACKUP_QUICK_SEARCH.map((source) => quickSearch(source)),
    charts(BackupManagerCharts),
    serviceSummary(BackupManagerSummary),
    serviceConditions(BACKUP_CONDITIONS),
  ],
});
