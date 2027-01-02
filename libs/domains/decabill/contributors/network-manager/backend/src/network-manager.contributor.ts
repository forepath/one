import { NETWORK_MANAGER_API } from '@decabill/network-manager-api';
import {
  addon,
  alertRules,
  charts,
  defineDecabillContributor,
  navigationEntry,
  quickSearch,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job, provideApi } from '@forepath/shared/backend/util-contributors';

import { NETWORK_MANAGER_ALERT_RULES } from './constants/network-manager-alert-rules.constants';
import { NETWORK_MANAGER_MODULE_KEY, NETWORK_MANAGER_TAB_ID } from './constants/network-manager.constants';
import { NETWORK_MANAGER_SCOPES } from './constants/network-manager.scopes';
import { NETWORK_MANAGER_SETTINGS } from './constants/network-manager.settings';
import { NETWORK_PRESET_PAGES, NETWORK_PRESET_ROLLOUT_JOB } from './constants/network-presets.constants';
import { NetworkManagerAddon } from './contributions/network-manager.addon';
import { NetworkManagerCharts } from './contributions/network-manager.charts';
import { NETWORK_QUICK_SEARCH } from './contributions/network-manager.quick-search';
import { NetworkManagerSummary } from './contributions/network-manager.summary';
import { AdminNetworkInterfacesController } from './controllers/admin-network-interfaces.controller';
import { AdminNetworkIpsController } from './controllers/admin-network-ips.controller';
import { AdminNetworkManagerController } from './controllers/admin-network-manager.controller';
import { AdminNetworkPresetsController } from './controllers/admin-network-presets.controller';
import { AdminNetworkServicePresetsController } from './controllers/admin-network-service-presets.controller';
import { NetworkInterfacesController } from './controllers/network-interfaces.controller';
import { NetworkIpsController } from './controllers/network-ips.controller';
import { NetworkManagerController } from './controllers/network-manager.controller';
import { NetworkPresetsController } from './controllers/network-presets.controller';
import { NetworkServicePresetsController } from './controllers/network-service-presets.controller';
import { NetworkManagerChangeEntity } from './entities/network-manager-change.entity';
import { NetworkManagerEntryEntity } from './entities/network-manager-entry.entity';
import { NetworkManagerIpsEntity } from './entities/network-manager-ips.entity';
import { NetworkManagerPresetAssignmentEntity } from './entities/network-manager-preset-assignment.entity';
import { NetworkManagerPresetRolloutEntity } from './entities/network-manager-preset-rollout.entity';
import { NetworkManagerPresetEntity } from './entities/network-manager-preset.entity';
import { NetworkManagerRuleEntity } from './entities/network-manager-rule.entity';
import { NetworkManagerSummaryEntity } from './entities/network-manager-summary.entity';
import { NETWORK_MANAGER_EVENTS } from './events/network-manager.events';
import { NetworkManagerCollectJob } from './jobs/network-manager-collect.job';
import { NetworkManagerRolloutJob } from './jobs/network-manager-rollout.job';
import { NetworkManagerChangesRepository } from './repositories/network-manager-changes.repository';
import { NetworkManagerEntriesRepository } from './repositories/network-manager-entries.repository';
import { NetworkManagerIpsRepository } from './repositories/network-manager-ips.repository';
import { NetworkManagerPresetAssignmentsRepository } from './repositories/network-manager-preset-assignments.repository';
import { NetworkManagerPresetRolloutsRepository } from './repositories/network-manager-preset-rollouts.repository';
import { NetworkManagerPresetsRepository } from './repositories/network-manager-presets.repository';
import { NetworkManagerRulesRepository } from './repositories/network-manager-rules.repository';
import { NetworkManagerSummariesRepository } from './repositories/network-manager-summaries.repository';
import { NetworkManagerIpsCollectService } from './services/ips/network-manager-ips-collect.service';
import { NetworkManagerIpsConfigService } from './services/ips/network-manager-ips-config.service';
import { NetworkManagerIpsNoticesService } from './services/ips/network-manager-ips-notices.service';
import { NetworkManagerIpsPresetsService } from './services/ips/network-manager-ips-presets.service';
import { NetworkManagerIpsSetupService } from './services/ips/network-manager-ips-setup.service';
import { NetworkManagerIpsService } from './services/ips/network-manager-ips.service';
import { NetworkManagerAccessService } from './services/network-manager-access.service';
import { NetworkManagerApiService } from './services/network-manager-api.service';
import { NetworkManagerChangesService } from './services/network-manager-changes.service';
import { NetworkManagerEntriesService } from './services/network-manager-entries.service';
import { NetworkManagerFailuresService } from './services/network-manager-failures.service';
import { NetworkManagerFirewallService } from './services/network-manager-firewall.service';
import { NetworkManagerHostService } from './services/network-manager-host.service';
import { NetworkManagerLinkChecksService } from './services/network-manager-link-checks.service';
import { NetworkManagerLinksService } from './services/network-manager-links.service';
import { NetworkManagerOverviewService } from './services/network-manager-overview.service';
import { NetworkManagerOwnedChangesService } from './services/network-manager-owned-changes.service';
import { NetworkManagerOwnersService } from './services/network-manager-owners.service';
import { NetworkManagerReconcileService } from './services/network-manager-reconcile.service';
import { NetworkManagerSetupService } from './services/network-manager-setup.service';
import { NetworkManagerPresetAccessService } from './services/presets/network-manager-preset-access.service';
import { NetworkManagerPresetApplyService } from './services/presets/network-manager-preset-apply.service';
import { NetworkManagerPresetRolloutService } from './services/presets/network-manager-preset-rollout.service';
import { NetworkManagerPresetRulesService } from './services/presets/network-manager-preset-rules.service';
import { NetworkManagerPresetsService } from './services/presets/network-manager-presets.service';
import { NetworkManagerServicePresetsService } from './services/presets/network-manager-service-presets.service';

/** Interrupted or waiting rollouts go on within a minute. A changed preset starts its rollout at once. */
const ROLLOUT_INTERVAL_MS = 60_000;

export default defineDecabillContributor({
  key: NETWORK_MANAGER_MODULE_KEY,
  family: 'addon',
  displayName: 'Network',
  apiVersion: 1,
  settings: NETWORK_MANAGER_SETTINGS,
  scopes: NETWORK_MANAGER_SCOPES,
  events: NETWORK_MANAGER_EVENTS,
  entities: [
    NetworkManagerChangeEntity,
    NetworkManagerEntryEntity,
    NetworkManagerIpsEntity,
    NetworkManagerPresetAssignmentEntity,
    NetworkManagerPresetRolloutEntity,
    NetworkManagerPresetEntity,
    NetworkManagerRuleEntity,
    NetworkManagerSummaryEntity,
  ],
  controllers: [
    AdminNetworkInterfacesController,
    AdminNetworkIpsController,
    AdminNetworkManagerController,
    AdminNetworkPresetsController,
    AdminNetworkServicePresetsController,
    NetworkInterfacesController,
    NetworkIpsController,
    NetworkManagerController,
    NetworkPresetsController,
    NetworkServicePresetsController,
  ],
  providers: [
    NetworkManagerChangesRepository,
    NetworkManagerEntriesRepository,
    NetworkManagerIpsRepository,
    NetworkManagerPresetAssignmentsRepository,
    NetworkManagerPresetRolloutsRepository,
    NetworkManagerPresetsRepository,
    NetworkManagerRulesRepository,
    NetworkManagerSummariesRepository,
    NetworkManagerAccessService,
    NetworkManagerApiService,
    NetworkManagerChangesService,
    NetworkManagerEntriesService,
    NetworkManagerFailuresService,
    NetworkManagerFirewallService,
    NetworkManagerHostService,
    NetworkManagerLinkChecksService,
    NetworkManagerLinksService,
    NetworkManagerOverviewService,
    NetworkManagerOwnedChangesService,
    NetworkManagerOwnersService,
    NetworkManagerReconcileService,
    NetworkManagerSetupService,
    NetworkManagerIpsCollectService,
    NetworkManagerIpsConfigService,
    NetworkManagerIpsNoticesService,
    NetworkManagerIpsPresetsService,
    NetworkManagerIpsSetupService,
    NetworkManagerIpsService,
    NetworkManagerPresetAccessService,
    NetworkManagerPresetApplyService,
    NetworkManagerPresetRolloutService,
    NetworkManagerPresetRulesService,
    NetworkManagerPresetsService,
    NetworkManagerServicePresetsService,
  ],
  provides: [provideApi(NETWORK_MANAGER_API, NetworkManagerApiService)],
  jobs: [
    job('collect-network', {
      every: () => NETWORK_MANAGER_SETTINGS.values.collectIntervalMs,
      run: NetworkManagerCollectJob,
    }),
    job(NETWORK_PRESET_ROLLOUT_JOB, { every: () => ROLLOUT_INTERVAL_MS, run: NetworkManagerRolloutJob }),
  ],
  contributes: [
    addon(NetworkManagerAddon),
    serviceTab({ id: NETWORK_MANAGER_TAB_ID, label: 'Network', order: 140 }),
    ...NETWORK_PRESET_PAGES.map((page) => navigationEntry(page)),
    ...NETWORK_QUICK_SEARCH.map((source) => quickSearch(source)),
    charts(NetworkManagerCharts),
    serviceSummary(NetworkManagerSummary),
    alertRules(NETWORK_MANAGER_ALERT_RULES),
  ],
});
