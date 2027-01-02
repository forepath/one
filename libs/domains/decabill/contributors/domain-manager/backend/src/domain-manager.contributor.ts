import { DNS_MANAGER_API } from '@decabill/dns-manager-api';
import {
  addon,
  clampContributorJobIntervalMs,
  defineDecabillContributor,
  navigationEntry,
  onSameService,
  quickSearch,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job } from '@forepath/shared/backend/util-contributors';

import {
  DOMAIN_ACCOUNT_CHECK_INTERVAL_MS,
  DOMAIN_ACCOUNT_CHECK_JOB,
  DOMAIN_DISPLAY_NAME,
  DOMAIN_MODULE_KEY,
  DOMAIN_RECONCILE_INTERVAL_MS,
  DOMAIN_RECONCILE_JOB,
  DOMAIN_TAB_ID,
  DOMAIN_TLD_CHECK_INTERVAL_MS,
  DOMAIN_TLD_JOB,
} from './constants/domain-manager.constants';
import { DOMAIN_SCOPES } from './constants/domain-manager.scopes';
import { DOMAIN_SETTINGS } from './constants/domain-manager.settings';
import { DOMAIN_QUICK_SEARCH } from './constants/domain-quick-search.constants';
import { AdminDomainContactsNavigation } from './contributions/admin-domain-contacts.navigation';
import { AdminRegisteredDomainsNavigation } from './contributions/admin-registered-domains.navigation';
import { CustomerDomainContactsNavigation } from './contributions/customer-domain-contacts.navigation';
import { CustomerRegisteredDomainsNavigation } from './contributions/customer-registered-domains.navigation';
import { DomainManagerAddon } from './contributions/domain-manager.addon';
import { AdminDomainsController } from './controllers/admin-domains.controller';
import { DomainsController } from './controllers/domains.controller';
import { DomainContactEntity } from './entities/domain-contact.entity';
import { DomainOperationEntity } from './entities/domain-operation.entity';
import { DomainRegistrarStateEntity } from './entities/domain-registrar-state.entity';
import { DomainTldEntity } from './entities/domain-tld.entity';
import { DomainEntity } from './entities/domain.entity';
import { DOMAIN_EVENTS } from './events/domain-manager.events';
import { DomainPriceListsJob } from './jobs/domain-price-lists.job';
import { DomainReconcileJob } from './jobs/domain-reconcile.job';
import { DomainRegistrarAccountsJob } from './jobs/domain-registrar-accounts.job';
import { DomainContactsRepository } from './repositories/domain-contacts.repository';
import { DomainOperationsRepository } from './repositories/domain-operations.repository';
import { DomainRegistrarStatesRepository } from './repositories/domain-registrar-states.repository';
import { DomainTldsRepository } from './repositories/domain-tlds.repository';
import { DomainsRepository } from './repositories/domains.repository';
import { DomainChangesService } from './services/domain-changes.service';
import { DomainContactsService } from './services/domain-contacts.service';
import { DomainContractsService } from './services/domain-contracts.service';
import { DomainEventsService } from './services/domain-events.service';
import { DomainLifecycleService } from './services/domain-lifecycle.service';
import { DomainOrderingService } from './services/domain-ordering.service';
import { DomainOrdersService } from './services/domain-orders.service';
import { DomainRegistrarsService } from './services/domain-registrars.service';
import { DomainRenewalsService } from './services/domain-renewals.service';
import { DomainSearchService } from './services/domain-search.service';
import { DomainTldsService } from './services/domain-tlds.service';
import { DomainViewsService } from './services/domain-views.service';
import { DomainWatchService } from './services/domain-watch.service';
import { DomainZonesService } from './services/domain-zones.service';
import { DomainsService } from './services/domains.service';

/** The registrars are contributors of their own. DNS holds the zones of the domains. */
export default defineDecabillContributor({
  key: DOMAIN_MODULE_KEY,
  family: 'addon',
  displayName: DOMAIN_DISPLAY_NAME,
  apiVersion: 1,
  requires: [onSameService(DNS_MANAGER_API)],
  settings: DOMAIN_SETTINGS,
  scopes: DOMAIN_SCOPES,
  events: DOMAIN_EVENTS,
  entities: [DomainContactEntity, DomainOperationEntity, DomainRegistrarStateEntity, DomainTldEntity, DomainEntity],
  controllers: [DomainsController, AdminDomainsController],
  providers: [
    DomainContactsRepository,
    DomainOperationsRepository,
    DomainRegistrarStatesRepository,
    DomainTldsRepository,
    DomainsRepository,
    DomainChangesService,
    DomainContactsService,
    DomainContractsService,
    DomainEventsService,
    DomainLifecycleService,
    DomainOrderingService,
    DomainOrdersService,
    DomainRegistrarsService,
    DomainRenewalsService,
    DomainSearchService,
    DomainTldsService,
    DomainViewsService,
    DomainWatchService,
    DomainZonesService,
    DomainsService,
  ],
  jobs: [
    job(DOMAIN_RECONCILE_JOB, {
      every: () => clampContributorJobIntervalMs(DOMAIN_RECONCILE_INTERVAL_MS),
      run: DomainReconcileJob,
    }),
    job(DOMAIN_TLD_JOB, {
      every: () => clampContributorJobIntervalMs(DOMAIN_TLD_CHECK_INTERVAL_MS),
      run: DomainPriceListsJob,
    }),
    job(DOMAIN_ACCOUNT_CHECK_JOB, {
      every: () => clampContributorJobIntervalMs(DOMAIN_ACCOUNT_CHECK_INTERVAL_MS),
      run: DomainRegistrarAccountsJob,
    }),
  ],
  contributes: [
    addon(DomainManagerAddon),
    serviceTab({ id: DOMAIN_TAB_ID, label: DOMAIN_DISPLAY_NAME, order: 10 }),
    navigationEntry(CustomerRegisteredDomainsNavigation),
    navigationEntry(CustomerDomainContactsNavigation),
    navigationEntry(AdminRegisteredDomainsNavigation),
    navigationEntry(AdminDomainContactsNavigation),
    ...DOMAIN_QUICK_SEARCH.map((source) => quickSearch(source)),
  ],
});
