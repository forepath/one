import type { Routes } from '@angular/router';
import {
  defineDecabillContributorUi,
  offerPlanFieldsUi,
  orderPlanFieldsUi,
  serviceTabUi,
} from '@forepath/decabill/frontend/util-contributor-host';

import {
  DOMAIN_CONTACTS_PAGE_ID,
  DOMAIN_MANAGER_KEY,
  DOMAIN_SERVICE_KIND,
  DOMAIN_TAB_ID,
  DOMAINS_ADMIN_ROUTE_DATA_KEY,
  DOMAINS_PAGE_ID,
} from './constants/domain-manager.constants';
import { domainQuickSearchKinds } from './labels/domain-manager-quick-search.labels';
import { DOMAIN_MANAGER_SETTING_LABELS } from './labels/domain-manager-settings.labels';
import { domainManagerNotices } from './labels/domain-manager.notices';

const loadDomainRoutes = async (adminMode: boolean): Promise<Routes> => {
  const data = adminMode ? { [DOMAINS_ADMIN_ROUTE_DATA_KEY]: true } : undefined;
  const { RegisteredDomainsPageComponent } = await import(
    './components/registered-domains-page/registered-domains-page.component'
  );
  const { DomainDetailPageComponent } = await import('./components/domain-detail-page/domain-detail-page.component');

  return [
    { path: '', component: RegisteredDomainsPageComponent, data },
    { path: ':domainId', component: DomainDetailPageComponent, data },
  ];
};
const loadContactRoutes = async (adminMode: boolean): Promise<Routes> => [
  {
    path: '',
    component: (await import('./components/domain-contacts-page/domain-contacts-page.component'))
      .DomainContactsPageComponent,
    data: adminMode ? { [DOMAINS_ADMIN_ROUTE_DATA_KEY]: true } : undefined,
  },
];

/**
 * Domains add-on: the "Domain" service tab, the Domains and Domain contacts pages of customers and admins, and the
 * domain step of the order wizard, independent of the registrar behind them.
 */
export default defineDecabillContributorUi({
  key: DOMAIN_MANAGER_KEY,
  displayName: () => $localize`:@@domain-manager-colDomain:Domain`,
  state: () =>
    import('./constants/domain-manager-state.constants').then(({ DOMAIN_MANAGER_STATE }) => DOMAIN_MANAGER_STATE),
  labels: { settings: DOMAIN_MANAGER_SETTING_LABELS },
  routes: [
    {
      id: DOMAINS_PAGE_ID,
      area: 'customer',
      label: () => $localize`:@@domain-manager-title:Domains`,
      title: () => $localize`:@@domain-manager-navTitle:Your registered domains`,
      load: () => loadDomainRoutes(false),
    },
    {
      id: DOMAINS_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@domain-manager-title:Domains`,
      title: () => $localize`:@@domain-manager-navAdminTitle:Registered domains of all customers`,
      load: () => loadDomainRoutes(true),
    },
    {
      id: DOMAIN_CONTACTS_PAGE_ID,
      area: 'customer',
      label: () => $localize`:@@domain-manager-contactsTitle:Domain contacts`,
      title: () => $localize`:@@domain-manager-contactsNavTitle:Owners and other contacts of your domains`,
      load: () => loadContactRoutes(false),
    },
    {
      id: DOMAIN_CONTACTS_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@domain-manager-contactsTitle:Domain contacts`,
      title: () => $localize`:@@domain-manager-contactsNavAdminTitle:Domain contacts of all customers`,
      load: () => loadContactRoutes(true),
    },
  ],
  notices: domainManagerNotices,
  quickSearch: domainQuickSearchKinds,
  contributes: [
    serviceTabUi({
      id: DOMAIN_TAB_ID,
      label: () => $localize`:@@domain-manager-colDomain:Domain`,
      load: () =>
        import('./components/domain-tab/domain-tab.component').then((component) => component.DomainTabComponent),
    }),
    orderPlanFieldsUi({
      serviceKind: DOMAIN_SERVICE_KIND,
      stepLabel: () => $localize`:@@domain-manager-colDomain:Domain`,
      load: () =>
        import('./components/domain-order-fields/domain-order-fields.component').then(
          (component) => component.DomainOrderFieldsComponent,
        ),
    }),
    offerPlanFieldsUi({
      serviceKind: DOMAIN_SERVICE_KIND,
      load: () =>
        import('./components/offer-domain-fields/offer-domain-fields.component').then(
          (component) => component.OfferDomainFieldsComponent,
        ),
    }),
  ],
});
