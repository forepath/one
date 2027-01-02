import {
  addon,
  alertRules,
  defineDecabillContributor,
  serviceConditions,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job } from '@forepath/shared/backend/util-contributors';

import { ANTIVIRUS_ALERT_RULES } from './constants/antivirus-alert-rules.constants';
import { ANTIVIRUS_CONDITIONS } from './constants/antivirus-conditions.constants';
import { ANTIVIRUS_MODULE_KEY, ANTIVIRUS_TAB_ID } from './constants/antivirus.constants';
import { ANTIVIRUS_SCOPES } from './constants/antivirus.scopes';
import { ANTIVIRUS_SETTINGS } from './constants/antivirus.settings';
import { AntivirusAddon } from './contributions/antivirus.addon';
import { AntivirusSummary } from './contributions/antivirus.summary';
import { AdminAntivirusController } from './controllers/admin-antivirus.controller';
import { AntivirusController } from './controllers/antivirus.controller';
import { AntivirusScanEntity } from './entities/antivirus-scan.entity';
import { AntivirusSummaryEntity } from './entities/antivirus-summary.entity';
import { ANTIVIRUS_EVENTS } from './events/antivirus.events';
import { AntivirusCollectJob } from './jobs/antivirus-collect.job';
import { AntivirusScansRepository } from './repositories/antivirus-scans.repository';
import { AntivirusSummariesRepository } from './repositories/antivirus-summaries.repository';
import { AntivirusAccessService } from './services/antivirus-access.service';
import { AntivirusFilesService } from './services/antivirus-files.service';
import { AntivirusHostService } from './services/antivirus-host.service';
import { AntivirusResultsService } from './services/antivirus-results.service';
import { AntivirusSetupService } from './services/antivirus-setup.service';
import { AntivirusService } from './services/antivirus.service';

export default defineDecabillContributor({
  key: ANTIVIRUS_MODULE_KEY,
  family: 'addon',
  displayName: 'Antivirus',
  apiVersion: 1,
  settings: ANTIVIRUS_SETTINGS,
  scopes: ANTIVIRUS_SCOPES,
  events: ANTIVIRUS_EVENTS,
  entities: [AntivirusSummaryEntity, AntivirusScanEntity],
  controllers: [AntivirusController, AdminAntivirusController],
  providers: [
    AntivirusSummariesRepository,
    AntivirusScansRepository,
    AntivirusHostService,
    AntivirusSetupService,
    AntivirusAccessService,
    AntivirusResultsService,
    AntivirusFilesService,
    AntivirusService,
  ],
  jobs: [job('collect-status', { every: () => ANTIVIRUS_SETTINGS.values.collectIntervalMs, run: AntivirusCollectJob })],
  contributes: [
    addon(AntivirusAddon),
    serviceTab({ id: ANTIVIRUS_TAB_ID, label: 'Antivirus', order: 120 }),
    serviceSummary(AntivirusSummary),
    alertRules(ANTIVIRUS_ALERT_RULES),
    serviceConditions(ANTIVIRUS_CONDITIONS),
  ],
});
