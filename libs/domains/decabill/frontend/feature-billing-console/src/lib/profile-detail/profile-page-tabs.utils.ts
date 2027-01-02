import type { Type } from '@angular/core';
import { CUSTOMER_PROFILE_PAGE_ID, EMPLOYEE_PROFILE_PAGE_ID, SUPPLIER_PROFILE_PAGE_ID } from '@decabill/profiles-api';
import type { PageTabContext } from '@forepath/decabill/frontend/util-contributor-host';

import type { ContributorPageTab } from '../contributors/contributor-ui.types';

type LoadedTab = Pick<ContributorPageTab, 'lazy' | 'toInputs'>;

const loadedTab =
  (load: () => Promise<Type<unknown>>) =>
  (tab: string): LoadedTab => ({
    lazy: { ui: { key: 'profile-tabs' }, load },
    toInputs: ({ recordId, userId = '', name = '' }: PageTabContext) => ({ tab, recordId, userId, name }),
  });
const loadCustomerTabs = loadedTab(() =>
  import('./customer-record-tabs/customer-record-tabs.component').then((m) => m.CustomerRecordTabsComponent),
);
const loadEmployeeTabs = loadedTab(() =>
  import('./employee-record-tabs/employee-record-tabs.component').then((m) => m.EmployeeRecordTabsComponent),
);
const loadSupplierTabs = loadedTab(() =>
  import('./supplier-record-tabs/supplier-record-tabs.component').then((m) => m.SupplierRecordTabsComponent),
);

/** Tabs on the pages of profiles whose areas are still part of this library. Call it after the texts are loaded. */
export function profilePageTabs(): Record<string, readonly ContributorPageTab[]> {
  return {
    [CUSTOMER_PROFILE_PAGE_ID]: [
      { id: 'subscriptions', label: $localize`:@@featureProfileDetail-tabSubscriptions:Subscriptions`, position: 20 },
      { id: 'invoices', label: $localize`:@@featureProfileDetail-tabInvoices:Invoices`, position: 30 },
      { id: 'offers', label: $localize`:@@featureProfileDetail-tabOffers:Offers`, position: 40 },
      { id: 'orders', label: $localize`:@@featureProfileDetail-tabOrders:Orders`, position: 50 },
      { id: 'shipments', label: $localize`:@@featureProfileDetail-tabShipments:Shipments`, position: 60 },
      { id: 'dunning', label: $localize`:@@featureProfileDetail-tabDunning:Dunning`, position: 70 },
      { id: 'projects', label: $localize`:@@featureProfileDetail-tabProjects:Projects`, position: 80 },
      { id: 'documents', label: $localize`:@@featureProfileDetail-tabDocuments:Documents`, position: 90 },
      {
        id: 'cloud-accounts',
        label: $localize`:@@featureProfileDetail-tabCloudAccounts:Cloud accounts`,
        position: 110,
      },
      { id: 'dns-accounts', label: $localize`:@@featureProfileDetail-tabDnsAccounts:DNS accounts`, position: 120 },
    ].map((tab) => ({ ...tab, ...loadCustomerTabs(tab.id) })),
    [EMPLOYEE_PROFILE_PAGE_ID]: [
      { id: 'time', label: $localize`:@@featureProfileDetail-tabTime:Time entries`, position: 20 },
      { id: 'trips', label: $localize`:@@featureProfileDetail-tabTrips:Trips`, position: 30 },
      { id: 'fuel', label: $localize`:@@featureProfileDetail-tabFuel:Fuel`, position: 40 },
      { id: 'accidents', label: $localize`:@@featureProfileDetail-tabAccidents:Accidents`, position: 50 },
      { id: 'licences', label: $localize`:@@featureProfileDetail-tabLicences:Licence checks`, position: 60 },
      { id: 'lendings', label: $localize`:@@featureProfileDetail-tabLendings:Lendings`, position: 70 },
      { id: 'documents', label: $localize`:@@featureProfileDetail-tabDocuments:Documents`, position: 80 },
    ].map((tab) => ({ ...tab, ...loadEmployeeTabs(tab.id) })),
    [SUPPLIER_PROFILE_PAGE_ID]: [
      { id: 'invoices', label: $localize`:@@featureProfileDetail-tabInvoices:Invoices`, position: 20 },
      { id: 'contracts', label: $localize`:@@featureProfileDetail-tabContracts:Contracts`, position: 30 },
      { id: 'articles', label: $localize`:@@featureProfileDetail-tabArticles:Articles`, position: 40 },
      { id: 'documents', label: $localize`:@@featureProfileDetail-tabDocuments:Documents`, position: 50 },
    ].map((tab) => ({ ...tab, ...loadSupplierTabs(tab.id) })),
  };
}
