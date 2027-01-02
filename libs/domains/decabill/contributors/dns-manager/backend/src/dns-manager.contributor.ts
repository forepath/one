import { DNS_MANAGER_API } from '@decabill/dns-manager-api';
import {
  addon,
  clampContributorJobIntervalMs,
  defineDecabillContributor,
  navigationEntry,
  quickSearch,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job, provideApi } from '@forepath/shared/backend/util-contributors';

import { DNS_QUICK_SEARCH } from './constants/dns-manager-quick-search.constants';
import {
  DNS_MANAGER_CHECK_INTERVAL_MS,
  DNS_MANAGER_CHECK_JOB,
  DNS_MANAGER_MODULE_KEY,
  DNS_MANAGER_TAB_ID,
} from './constants/dns-manager.constants';
import { DNS_MANAGER_SETTINGS } from './constants/dns-manager.settings';
import { AdminDomainsNavigation } from './contributions/admin-domains.navigation';
import { CustomerDomainsNavigation } from './contributions/customer-domains.navigation';
import { DnsManagerAddon } from './contributions/dns-manager.addon';
import { AdminDnsDomainsController } from './controllers/admin-dns-domains.controller';
import { AdminDnsManagerController } from './controllers/admin-dns-manager.controller';
import { DnsDomainsController } from './controllers/dns-domains.controller';
import { DnsManagerController } from './controllers/dns-manager.controller';
import { DnsLabelHoldEntity } from './entities/dns-label-hold.entity';
import { DnsOwnedRecordEntity } from './entities/dns-owned-record.entity';
import { DnsRecordCleanupEntity } from './entities/dns-record-cleanup.entity';
import { DNS_MANAGER_EVENTS } from './events/dns-manager.events';
import { DnsDomainChecksJob } from './jobs/dns-domain-checks.job';
import { DnsLabelHoldsRepository } from './repositories/dns-label-holds.repository';
import { DnsOwnedRecordsRepository } from './repositories/dns-owned-records.repository';
import { DnsRecordCleanupsRepository } from './repositories/dns-record-cleanups.repository';
import { AdminDnsDomainsService } from './services/admin-dns-domains.service';
import { DnsAccessService } from './services/dns-access.service';
import { DnsAssignmentsService } from './services/dns-assignments.service';
import { DnsDomainDetailsService } from './services/dns-domain-details.service';
import { DnsDomainsService } from './services/dns-domains.service';
import { DnsEventsService } from './services/dns-events.service';
import { DnsGrantsService } from './services/dns-grants.service';
import { DnsManagerApiService } from './services/dns-manager-api.service';
import { DnsManagerService } from './services/dns-manager.service';
import { DnsOwnDomainsService } from './services/dns-own-domains.service';
import { DnsOwnedRecordsService } from './services/dns-owned-records.service';
import { DnsRecordCleanupService } from './services/dns-record-cleanup.service';
import { DnsRecordsService } from './services/dns-records.service';
import { DnsSubdomainsService } from './services/dns-subdomains.service';

/** Zones, grants, DNS accounts of customers and the DNS providers belong to the host. */
export default defineDecabillContributor({
  key: DNS_MANAGER_MODULE_KEY,
  family: 'addon',
  displayName: 'DNS',
  apiVersion: 1,
  settings: DNS_MANAGER_SETTINGS,
  events: DNS_MANAGER_EVENTS,
  entities: [DnsLabelHoldEntity, DnsOwnedRecordEntity, DnsRecordCleanupEntity],
  controllers: [DnsManagerController, AdminDnsManagerController, DnsDomainsController, AdminDnsDomainsController],
  providers: [
    DnsLabelHoldsRepository,
    DnsOwnedRecordsRepository,
    DnsRecordCleanupsRepository,
    DnsEventsService,
    DnsAccessService,
    DnsRecordsService,
    DnsRecordCleanupService,
    DnsOwnDomainsService,
    DnsSubdomainsService,
    DnsAssignmentsService,
    DnsGrantsService,
    DnsOwnedRecordsService,
    DnsManagerService,
    DnsDomainDetailsService,
    DnsDomainsService,
    AdminDnsDomainsService,
  ],
  jobs: [
    job(DNS_MANAGER_CHECK_JOB, {
      every: () => clampContributorJobIntervalMs(DNS_MANAGER_CHECK_INTERVAL_MS),
      run: DnsDomainChecksJob,
    }),
  ],
  provides: [provideApi(DNS_MANAGER_API, DnsManagerApiService)],
  contributes: [
    addon(DnsManagerAddon),
    serviceTab({ id: DNS_MANAGER_TAB_ID, label: 'DNS', order: 110 }),
    navigationEntry(CustomerDomainsNavigation),
    navigationEntry(AdminDomainsNavigation),
    ...DNS_QUICK_SEARCH.map((source) => quickSearch(source)),
  ],
});
