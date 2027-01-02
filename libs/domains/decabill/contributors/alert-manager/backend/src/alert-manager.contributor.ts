import {
  addon,
  alertRules,
  charts,
  clampContributorJobIntervalMs,
  customerTasks,
  defineDecabillContributor,
  navigationEntry,
  quickSearch,
  serviceConditions,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job } from '@forepath/shared/backend/util-contributors';

import { ALERT_DEFAULT_RULES } from './constants/alert-default-rules.constants';
import { ALERT_CONDITIONS } from './constants/alert-manager-conditions.constants';
import {
  ALERT_DISPLAY_NAME,
  ALERT_EVALUATE_JOB,
  ALERT_HOST_SAMPLE_INTERVAL_MS,
  ALERT_HOST_SAMPLES_JOB,
  ALERT_MAINTENANCE_JOB,
  ALERT_MODULE_KEY,
  ALERT_TAB_ID,
} from './constants/alert-manager.constants';
import { ALERT_SCOPES } from './constants/alert-manager.scopes';
import { ALERT_SETTINGS } from './constants/alert-manager.settings';
import { ALERT_PAGES } from './constants/alert-pages.constants';
import { AlertManagerAddon } from './contributions/alert-manager.addon';
import { AlertManagerCharts } from './contributions/alert-manager.charts';
import { AlertManagerCustomerTasks } from './contributions/alert-manager.customer-tasks';
import { ALERT_QUICK_SEARCH } from './contributions/alert-manager.quick-search';
import { AlertManagerSummary } from './contributions/alert-manager.summary';
import { AdminAlertServiceController } from './controllers/admin-alert-service.controller';
import { AdminAlertsController } from './controllers/admin-alerts.controller';
import { AlertServiceController } from './controllers/alert-service.controller';
import { AlertsController } from './controllers/alerts.controller';
import { AlertChannelEntity } from './entities/alert-channel.entity';
import { AlertCounterEntity } from './entities/alert-counter.entity';
import { AlertDeliveryEntity } from './entities/alert-delivery.entity';
import { AlertHostSampleEntity } from './entities/alert-host-sample.entity';
import { AlertIncidentEntity } from './entities/alert-incident.entity';
import { AlertPresetAssignmentEntity } from './entities/alert-preset-assignment.entity';
import { AlertPresetEntity } from './entities/alert-preset.entity';
import { AlertRuleEntity } from './entities/alert-rule.entity';
import { ALERT_EVENTS } from './events/alert-manager.events';
import { alertDeliveryJob } from './jobs/alert-delivery.job';
import { AlertEvaluationJob } from './jobs/alert-evaluation.job';
import { AlertHostSamplesJob } from './jobs/alert-host-samples.job';
import { AlertMaintenanceJob } from './jobs/alert-maintenance.job';
import { AlertChannelsRepository } from './repositories/alert-channels.repository';
import { AlertCountersRepository } from './repositories/alert-counters.repository';
import { AlertDeliveriesRepository } from './repositories/alert-deliveries.repository';
import { AlertHostSamplesRepository } from './repositories/alert-host-samples.repository';
import { AlertIncidentsRepository } from './repositories/alert-incidents.repository';
import { AlertPresetsRepository } from './repositories/alert-presets.repository';
import { AlertRulesRepository } from './repositories/alert-rules.repository';
import { AlertAccessService } from './services/alert-access.service';
import { AlertChannelsService } from './services/alert-channels.service';
import { AlertDatasetsService } from './services/alert-datasets.service';
import { AlertDeliveryService } from './services/alert-delivery.service';
import { AlertEmailService } from './services/alert-email.service';
import { AlertEvaluatorService } from './services/alert-evaluator.service';
import { AlertEventsService } from './services/alert-events.service';
import { AlertHostSamplesService } from './services/alert-host-samples.service';
import { AlertIncidentsService } from './services/alert-incidents.service';
import { AlertLimitsService } from './services/alert-limits.service';
import { AlertOverviewService } from './services/alert-overview.service';
import { AlertPresetsService } from './services/alert-presets.service';
import { AlertReadingsService } from './services/alert-readings.service';
import { AlertRulesService } from './services/alert-rules.service';

/** Checks what servers, usage and other add-ons report, and tells the channels of the customer. */
export default defineDecabillContributor({
  key: ALERT_MODULE_KEY,
  family: 'addon',
  displayName: ALERT_DISPLAY_NAME,
  apiVersion: 1,
  settings: ALERT_SETTINGS,
  scopes: ALERT_SCOPES,
  events: ALERT_EVENTS,
  entities: [
    AlertChannelEntity,
    AlertCounterEntity,
    AlertPresetEntity,
    AlertPresetAssignmentEntity,
    AlertRuleEntity,
    AlertIncidentEntity,
    AlertDeliveryEntity,
    AlertHostSampleEntity,
  ],
  controllers: [AlertsController, AlertServiceController, AdminAlertsController, AdminAlertServiceController],
  providers: [
    AlertChannelsRepository,
    AlertCountersRepository,
    AlertDeliveriesRepository,
    AlertHostSamplesRepository,
    AlertIncidentsRepository,
    AlertPresetsRepository,
    AlertRulesRepository,
    AlertAccessService,
    AlertChannelsService,
    AlertDatasetsService,
    AlertDeliveryService,
    AlertEmailService,
    AlertEvaluatorService,
    AlertEventsService,
    AlertHostSamplesService,
    AlertIncidentsService,
    AlertLimitsService,
    AlertOverviewService,
    AlertPresetsService,
    AlertReadingsService,
    AlertRulesService,
  ],
  jobs: [
    // Slightly under a minute: the collector ticks every minute.
    job(ALERT_EVALUATE_JOB, { every: () => clampContributorJobIntervalMs(50_000), run: AlertEvaluationJob }),
    job(ALERT_HOST_SAMPLES_JOB, {
      every: () => clampContributorJobIntervalMs(ALERT_HOST_SAMPLE_INTERVAL_MS - 10_000),
      run: AlertHostSamplesJob,
    }),
    job(ALERT_MAINTENANCE_JOB, { every: () => clampContributorJobIntervalMs(5 * 60_000), run: AlertMaintenanceJob }),
  ],
  queueJobs: [alertDeliveryJob],
  contributes: [
    addon(AlertManagerAddon),
    serviceTab({ id: ALERT_TAB_ID, label: ALERT_DISPLAY_NAME, order: 90 }),
    ...ALERT_PAGES.map((page) => navigationEntry(page)),
    ...ALERT_QUICK_SEARCH.map((source) => quickSearch(source)),
    charts(AlertManagerCharts),
    serviceSummary(AlertManagerSummary),
    customerTasks(AlertManagerCustomerTasks),
    alertRules(ALERT_DEFAULT_RULES),
    serviceConditions(ALERT_CONDITIONS),
  ],
});
