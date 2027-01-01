import type { ContributorUiModule } from '../contributor-ui.types';

import { DomainContactsPageComponent } from './domain-contacts-page/domain-contacts-page.component';
import { DomainDetailPageComponent } from './domain-detail-page/domain-detail-page.component';
import { DOMAIN_MANAGER_SETTING_LABELS } from './domain-manager-settings-labels';
import {
  DOMAINS_ADMIN_ROUTE_DATA_KEY,
  DOMAINS_PAGE_ID,
  DOMAIN_CONTACTS_PAGE_ID,
  DOMAIN_MODULE_KEY,
  DOMAIN_TAB_ID,
} from './domain-manager.constants';
import { domainManagerNotificationPresenters } from './domain-manager.notifications';
import { domainQuickSearchKinds } from './domain-manager.quick-search';
import { DomainOrderFieldsComponent } from './domain-order-fields/domain-order-fields.component';
import { DomainTabComponent } from './domain-tab/domain-tab.component';
import { OfferDomainFieldsComponent } from './offer-domain-fields/offer-domain-fields.component';
import { RegisteredDomainsPageComponent } from './registered-domains-page/registered-domains-page.component';

const adminData = { [DOMAINS_ADMIN_ROUTE_DATA_KEY]: true };

/**
 * Console side of the Domain add-on: the "Domain" service tab and the Domains and Domain contacts pages of
 * customers and administrators, and the domain step of the order wizard, independent of the registrar behind them.
 */
export const domainManagerContributorUi: ContributorUiModule = {
  quickSearchKinds: domainQuickSearchKinds,
  orderPlanFields: {
    domain: { component: DomainOrderFieldsComponent, stepLabel: $localize`:@@featureDomains-colDomain:Domain` },
  },
  offerPlanFields: { domain: OfferDomainFieldsComponent },
  tabComponents: { [DOMAIN_TAB_ID]: DomainTabComponent },
  tabLabels: () => ({ [DOMAIN_TAB_ID]: $localize`:@@featureDomains-colDomain:Domain` }),
  notificationSources: () => ({ [DOMAIN_MODULE_KEY]: $localize`:@@featureDomains-colDomain:Domain` }),
  pages: {
    [DOMAINS_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@featureDomains-title:Domains`,
        title: $localize`:@@featureDomains-navTitle:Your registered domains`,
        routes: [
          { path: '', component: RegisteredDomainsPageComponent },
          { path: ':domainId', component: DomainDetailPageComponent },
        ],
      },
      {
        area: 'admin',
        label: $localize`:@@featureDomains-title:Domains`,
        title: $localize`:@@featureDomains-navAdminTitle:Registered domains of all customers`,
        routes: [
          { path: '', component: RegisteredDomainsPageComponent, data: adminData },
          { path: ':domainId', component: DomainDetailPageComponent, data: adminData },
        ],
      },
    ],
    [DOMAIN_CONTACTS_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@featureDomains-contactsTitle:Domain contacts`,
        title: $localize`:@@featureDomains-contactsNavTitle:Owners and other contacts of your domains`,
        routes: [{ path: '', component: DomainContactsPageComponent }],
      },
      {
        area: 'admin',
        label: $localize`:@@featureDomains-contactsTitle:Domain contacts`,
        title: $localize`:@@featureDomains-contactsNavAdminTitle:Domain contacts of all customers`,
        routes: [{ path: '', component: DomainContactsPageComponent, data: adminData }],
      },
    ],
  },
  settingLabels: DOMAIN_MANAGER_SETTING_LABELS,
  notificationPresenters: domainManagerNotificationPresenters,
};
